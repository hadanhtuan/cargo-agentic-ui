import type { BaseEvent, RunAgentInput } from '@ag-ui/client';
import { AbstractAgent, EventType, randomUUID } from '@ag-ui/client';
import { convertAGUIMessagesToMastra } from '@ag-ui/mastra';
import type { Agent } from '@mastra/core/agent';
import type { CoreMessage } from '@mastra/core/llm';
import { RequestContext } from '@mastra/core/request-context';
import { Observable } from 'rxjs';

import { defaultStore, type Store } from './memory-store.js';
import {
  type AgUiBridge,
  type AgUiStepEvent,
  type AgUiToolCallEvent,
  attachBridge,
} from './step-bridge.js';

interface ExtendedLocalAgentOptions {
  agentId: string;
  agent: Agent;
  resourceId: string;
  requestContext?: RequestContext;
  store?: Store;
}

interface ClientToolDefinition {
  id: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

type InterruptKind = 'approval' | 'suspend';

interface InterruptDescriptor {
  kind: InterruptKind;
  runId: string;
  toolCallId?: string;
}

interface PendingInterrupt extends InterruptDescriptor {
  toolCallId: string;
  toolName: string;
  args: unknown;
  resumeSchema?: string;
  suspendPayload?: unknown;
}

interface StreamHandlers {
  onTextPart: (delta: string, messageId: string) => void;
  onToolCallPart: (value: {
    toolCallId: string;
    toolName: string;
    args: unknown;
  }) => void;
  onToolResultPart: (value: { toolCallId: string; result: unknown }) => void;
  onRunInterrupted: (interrupt: PendingInterrupt) => void;
  onRunFinished: () => void;
  onError: (error: unknown) => void;
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return value as UnknownRecord;
}

function getNestedRecord(
  record: UnknownRecord | undefined,
  key: string,
): UnknownRecord | undefined {
  return asRecord(record?.[key]);
}

function getNestedString(
  record: UnknownRecord | undefined,
  key: string,
): string | undefined {
  const value = record?.[key];
  return typeof value === 'string' ? value : undefined;
}

function createToolCallCacheKey(
  agentId: string,
  threadId: string,
  toolCallId: string,
): string {
  return `${agentId}:${threadId}:${toolCallId}`;
}

function readThoughtSignature(value: unknown): string | undefined {
  const record = asRecord(value);
  const googleMetadata = getNestedRecord(
    getNestedRecord(record, 'providerMetadata'),
    'google',
  );
  const googleOptions = getNestedRecord(
    getNestedRecord(record, 'providerOptions'),
    'google',
  );
  return (
    getNestedString(googleMetadata, 'thoughtSignature') ??
    getNestedString(googleOptions, 'thoughtSignature')
  );
}

function setThoughtSignature(
  value: UnknownRecord,
  thoughtSignature: string,
): UnknownRecord {
  const providerOptions = getNestedRecord(value, 'providerOptions') ?? {};
  const googleOptions = getNestedRecord(providerOptions, 'google') ?? {};
  return {
    ...value,
    providerOptions: {
      ...providerOptions,
      google: { ...googleOptions, thoughtSignature },
    },
  };
}

function cacheToolCall(
  store: Store,
  agentId: string,
  threadId: string,
  value: unknown,
): void {
  const record = asRecord(value);
  const toolCallId = getNestedString(record, 'toolCallId');
  if (!toolCallId) {
    return;
  }
  const cacheKey = createToolCallCacheKey(agentId, threadId, toolCallId);
  const thoughtSignature = readThoughtSignature(record);
  if (thoughtSignature) {
    store.set(cacheKey, { thoughtSignature });
  }
  const toolName = getNestedString(record, 'toolName');
  if (toolName) {
    store.set(cacheKey, { toolName });
  }
}

function rewriteParts(
  messages: CoreMessage[],
  role: string,
  rewrite: (part: UnknownRecord) => UnknownRecord | undefined,
): CoreMessage[] {
  return messages.map((message) => {
    const messageRecord = asRecord(message);
    const content = messageRecord?.['content'];
    if (!messageRecord || messageRecord['role'] !== role) {
      return message;
    }
    if (!Array.isArray(content)) {
      return message;
    }
    let changed = false;
    const nextContent = content.map((part) => {
      const partRecord = asRecord(part);
      const next = partRecord ? rewrite(partRecord) : undefined;
      if (!next) {
        return part;
      }
      changed = true;
      return next;
    });
    return changed
      ? ({ ...messageRecord, content: nextContent } as CoreMessage)
      : message;
  });
}

function rehydrateThoughtSignatures(
  store: Store,
  messages: CoreMessage[],
  agentId: string,
  threadId: string,
): CoreMessage[] {
  return rewriteParts(messages, 'assistant', (part) => {
    if (part['type'] !== 'tool-call' || readThoughtSignature(part)) {
      return undefined;
    }
    const toolCallId = getNestedString(part, 'toolCallId');
    const cached = toolCallId
      ? store.get(createToolCallCacheKey(agentId, threadId, toolCallId))
      : undefined;
    return cached?.thoughtSignature
      ? setThoughtSignature(part, cached.thoughtSignature)
      : undefined;
  });
}

function rehydrateToolResultNames(
  store: Store,
  messages: CoreMessage[],
  agentId: string,
  threadId: string,
): CoreMessage[] {
  return rewriteParts(messages, 'tool', (part) => {
    const toolName = getNestedString(part, 'toolName');
    if (
      part['type'] !== 'tool-result' ||
      (toolName && toolName !== 'unknown')
    ) {
      return undefined;
    }
    const toolCallId = getNestedString(part, 'toolCallId');
    const cached = toolCallId
      ? store.get(createToolCallCacheKey(agentId, threadId, toolCallId))
      : undefined;
    return cached?.toolName
      ? { ...part, toolName: cached.toolName }
      : undefined;
  });
}

function toClientTools(
  tools: RunAgentInput['tools'],
): Record<string, ClientToolDefinition> {
  return tools.reduce<Record<string, ClientToolDefinition>>((result, tool) => {
    result[tool.name] = {
      id: tool.name,
      description: tool.description,
      inputSchema: tool.parameters,
    };
    return result;
  }, {});
}

function finalizeActiveToolCall(
  activeToolCallId: string | undefined,
  activeToolName: string | undefined,
  clientToolNames: Set<string>,
  handlers: Pick<StreamHandlers, 'onToolResultPart'>,
  errorMessage = 'Tool execution finished without a streamed result.',
): void {
  if (
    !activeToolCallId ||
    !activeToolName ||
    clientToolNames.has(activeToolName)
  ) {
    return;
  }
  handlers.onToolResultPart({
    toolCallId: activeToolCallId,
    result: { error: errorMessage },
  });
}

function createInterruptId(descriptor: InterruptDescriptor): string {
  return [descriptor.kind, descriptor.runId, descriptor.toolCallId ?? ''].join(
    ':',
  );
}

function parseInterruptId(
  value: string | undefined,
): InterruptDescriptor | null {
  if (!value) {
    return null;
  }
  const [kind, runId, toolCallId] = value.split(':');
  if ((kind !== 'approval' && kind !== 'suspend') || !runId) {
    return null;
  }
  return { kind, runId, toolCallId: toolCallId || undefined };
}

function readApproved(value: unknown): boolean | undefined {
  const approved = asRecord(value)?.['approved'];
  return typeof approved === 'boolean' ? approved : undefined;
}

function safeParseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export class ExtendedMastraAgent extends AbstractAgent {
  override readonly agentId: string;
  readonly agent: Agent;
  readonly resourceId: string;
  readonly requestContext: RequestContext;
  readonly store: Store;

  constructor(options: ExtendedLocalAgentOptions) {
    super({ agentId: options.agentId });
    this.agentId = options.agentId;
    this.agent = options.agent;
    this.resourceId = options.resourceId;
    this.requestContext = options.requestContext ?? new RequestContext();
    this.store = options.store ?? defaultStore;
  }

  override clone(): ExtendedMastraAgent {
    return new ExtendedMastraAgent({
      agentId: this.agentId,
      agent: this.agent,
      resourceId: this.resourceId,
      requestContext: this.requestContext,
      store: this.store,
    });
  }

  override run(input: RunAgentInput): ReturnType<AbstractAgent['run']> {
    return new Observable<BaseEvent>((observer) => {
      const assistantMessageId = randomUUID();
      const startedSteps = new Set<string>();
      const finishedSteps = new Set<string>();

      const emitStep = (event: AgUiStepEvent): void => {
        const seen = event.kind === 'started' ? startedSteps : finishedSteps;
        if (seen.has(event.stepName)) {
          return;
        }
        seen.add(event.stepName);
        observer.next({
          type:
            event.kind === 'started'
              ? EventType.STEP_STARTED
              : EventType.STEP_FINISHED,
          stepName: event.stepName,
        } as BaseEvent);
      };

      const emitToolCall = (event: AgUiToolCallEvent): void => {
        const toolCallId = event.toolCallId ?? randomUUID();
        observer.next({
          type: EventType.TOOL_CALL_START,
          parentMessageId: assistantMessageId,
          toolCallId,
          toolCallName: event.toolName,
        } as BaseEvent);
        observer.next({
          type: EventType.TOOL_CALL_ARGS,
          toolCallId,
          delta: JSON.stringify(event.args ?? {}),
        } as BaseEvent);
        observer.next({
          type: EventType.TOOL_CALL_END,
          toolCallId,
        } as BaseEvent);
        if (event.result !== undefined) {
          observer.next({
            type: EventType.TOOL_CALL_RESULT,
            toolCallId,
            content: JSON.stringify(event.result),
            messageId: randomUUID(),
            role: 'tool',
          } as BaseEvent);
        }
      };

      const bridge: AgUiBridge = { emit: emitStep, emitToolCall };
      attachBridge(this.requestContext, bridge);

      observer.next({
        type: EventType.RUN_STARTED,
        threadId: input.threadId,
        runId: input.runId,
      } as BaseEvent);

      void this.streamMastraAgent(input, assistantMessageId, {
        onTextPart: (delta, messageId) => {
          observer.next({
            type: EventType.TEXT_MESSAGE_CHUNK,
            role: 'assistant',
            messageId,
            delta,
          } as BaseEvent);
        },
        onToolCallPart: ({ toolCallId, toolName, args }) => {
          observer.next({
            type: EventType.TOOL_CALL_START,
            parentMessageId: assistantMessageId,
            toolCallId,
            toolCallName: toolName,
          } as BaseEvent);
          observer.next({
            type: EventType.TOOL_CALL_ARGS,
            toolCallId,
            delta: JSON.stringify(args),
          } as BaseEvent);
          observer.next({
            type: EventType.TOOL_CALL_END,
            toolCallId,
          } as BaseEvent);
        },
        onToolResultPart: ({ toolCallId, result }) => {
          observer.next({
            type: EventType.TOOL_CALL_RESULT,
            toolCallId,
            content: JSON.stringify(result),
            messageId: randomUUID(),
            role: 'tool',
          } as BaseEvent);
        },
        onRunInterrupted: (interrupt) => {
          observer.next({
            type: EventType.RUN_FINISHED,
            threadId: input.threadId,
            runId: input.runId,
            outcome: {
              type: 'interrupt',
              interrupts: [
                {
                  id: createInterruptId(interrupt),
                  reason:
                    interrupt.kind === 'approval'
                      ? 'human_approval'
                      : 'tool_suspended',
                  toolCallId: interrupt.toolCallId,
                  responseSchema: asRecord(
                    safeParseJson(interrupt.resumeSchema ?? ''),
                  ),
                  metadata: {
                    kind: interrupt.kind,
                    toolName: interrupt.toolName,
                    args: interrupt.args,
                    suspendPayload: interrupt.suspendPayload,
                  },
                },
              ],
            },
          } as BaseEvent);
          observer.complete();
        },
        onRunFinished: () => {
          observer.next({
            type: EventType.RUN_FINISHED,
            threadId: input.threadId,
            runId: input.runId,
            outcome: { type: 'success' },
          } as BaseEvent);
          observer.complete();
        },
        onError: (error) => {
          observer.error(error);
        },
      });
    }) as unknown as ReturnType<AbstractAgent['run']>;
  }

  private async streamMastraAgent(
    input: RunAgentInput,
    assistantMessageId: string,
    handlers: StreamHandlers,
  ): Promise<void> {
    const messagesForConversion = input.messages.map((message) =>
      message.role === 'developer' ? { ...message, role: 'user' } : message,
    );
    const mastraMessages = convertAGUIMessagesToMastra(
      messagesForConversion as never,
    ) as CoreMessage[];
    const messages = rehydrateThoughtSignatures(
      this.store,
      rehydrateToolResultNames(
        this.store,
        mastraMessages,
        this.agentId,
        input.threadId,
      ),
      this.agentId,
      input.threadId,
    );
    const clientTools = toClientTools(input.tools);
    const clientToolNames = new Set(Object.keys(clientTools));

    this.requestContext.set('ag-ui', { context: input.context });

    let activeToolCallId: string | undefined;
    let activeToolName: string | undefined;

    try {
      const stream = await this.createMastraStream(
        input,
        messages,
        clientTools,
      );

      for await (const chunk of stream.fullStream) {
        switch ((chunk as { type?: string }).type) {
          case 'text-delta':
          case 'reasoning-delta': {
            const text = (chunk as { payload?: { text?: string } }).payload
              ?.text;
            if (typeof text === 'string' && text.length > 0) {
              handlers.onTextPart(text, assistantMessageId);
            }
            break;
          }
          case 'tool-call': {
            const payload = (
              chunk as {
                payload: {
                  toolCallId: string;
                  toolName: string;
                  args: unknown;
                };
              }
            ).payload;
            activeToolCallId = payload.toolCallId;
            activeToolName = payload.toolName;
            cacheToolCall(this.store, this.agentId, input.threadId, payload);
            handlers.onToolCallPart(payload);
            break;
          }
          case 'tool-call-approval':
          case 'tool-call-suspended': {
            const payload = (
              chunk as {
                payload: {
                  toolCallId: string;
                  toolName: string;
                  args: unknown;
                  resumeSchema?: string;
                  suspendPayload?: unknown;
                };
              }
            ).payload;
            handlers.onRunInterrupted({
              kind:
                (chunk as { type: string }).type === 'tool-call-approval'
                  ? 'approval'
                  : 'suspend',
              runId: stream.runId,
              toolCallId: payload.toolCallId,
              toolName: payload.toolName,
              args: payload.args,
              resumeSchema: payload.resumeSchema,
              suspendPayload: payload.suspendPayload,
            });
            return;
          }
          case 'tool-result': {
            const payload = (
              chunk as { payload: { toolCallId: string; result: unknown } }
            ).payload;
            activeToolCallId = undefined;
            activeToolName = undefined;
            handlers.onToolResultPart(payload);
            break;
          }
          case 'tripwire': {
            const reason =
              (chunk as { payload?: { reason?: string } }).payload?.reason ??
              'The request was blocked by a guardrail.';
            handlers.onTextPart(reason, assistantMessageId);
            handlers.onRunFinished();
            return;
          }
          case 'error': {
            const error = (chunk as { payload: { error: unknown } }).payload
              .error;
            const message =
              error instanceof Error ? error.message : String(error);
            if (activeToolCallId) {
              finalizeActiveToolCall(
                activeToolCallId,
                activeToolName,
                clientToolNames,
                handlers,
                message,
              );
              handlers.onRunFinished();
              return;
            }
            handlers.onError(new Error(message));
            return;
          }
          case 'finish': {
            finalizeActiveToolCall(
              activeToolCallId,
              activeToolName,
              clientToolNames,
              handlers,
            );
            handlers.onRunFinished();
            return;
          }
        }
      }

      finalizeActiveToolCall(
        activeToolCallId,
        activeToolName,
        clientToolNames,
        handlers,
      );
      handlers.onRunFinished();
    } catch (error) {
      if (activeToolCallId) {
        finalizeActiveToolCall(
          activeToolCallId,
          activeToolName,
          clientToolNames,
          handlers,
          error instanceof Error ? error.message : 'Tool execution failed.',
        );
        handlers.onRunFinished();
        return;
      }
      handlers.onError(error);
    }
  }

  private async createMastraStream(
    input: RunAgentInput,
    messages: CoreMessage[],
    clientTools: Record<string, ClientToolDefinition>,
  ) {
    const resumeEntry = input.resume?.[0];
    const interrupt = parseInterruptId(resumeEntry?.interruptId);
    const memory = { thread: input.threadId, resource: this.resourceId };

    if (interrupt?.kind === 'approval') {
      const approved = readApproved(resumeEntry?.payload);
      if (approved === undefined) {
        throw new Error(
          'Approval resume payload must include an approved boolean.',
        );
      }
      const options = {
        runId: interrupt.runId,
        toolCallId: interrupt.toolCallId,
        memory,
        clientTools,
        requestContext: this.requestContext,
      };
      return approved
        ? this.agent.approveToolCall(options)
        : this.agent.declineToolCall(options);
    }

    if (interrupt?.kind === 'suspend') {
      return this.agent.resumeStream(resumeEntry?.payload, {
        runId: interrupt.runId,
        toolCallId: interrupt.toolCallId,
        memory,
        clientTools,
        requestContext: this.requestContext,
      });
    }

    return this.agent.stream(messages, {
      memory: this.agent.hasOwnMemory() ? memory : undefined,
      runId: input.runId,
      clientTools,
      requestContext: this.requestContext,
    });
  }
}

export function getExtendedLocalAgent(options: {
  mastra: { getAgent: (agentId: string) => Agent | undefined };
  agentId: string;
  resourceId: string;
  requestContext?: RequestContext;
  store?: Store;
}): ExtendedMastraAgent {
  const agent = options.mastra.getAgent(options.agentId);
  if (!agent) {
    throw new Error(`Agent ${options.agentId} not found`);
  }
  return new ExtendedMastraAgent({
    agentId: options.agentId,
    agent,
    resourceId: options.resourceId,
    requestContext: options.requestContext,
    store: options.store,
  });
}
