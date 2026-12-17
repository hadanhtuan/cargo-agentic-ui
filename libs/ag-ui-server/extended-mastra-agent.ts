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
  type AgUiState,
  type AgUiStepEvent,
  type AgUiToolCallEvent,
  attachBridge,
} from './step-bridge.js';
import type { ToolEvent, ToolEventListener } from './tool-events.js';

interface ExtendedLocalAgentOptions {
  agentId: string;
  agent: Agent;
  resourceId: string;
  requestContext?: RequestContext;
  store?: Store;
  onToolEvent?: ToolEventListener;
}

type ToolEventInput = Omit<ToolEvent, 'threadId' | 'runId'>;

interface JsonPatchOperation {
  op: 'add' | 'replace' | 'remove';
  path: string;
  value?: unknown;
}

interface SystemContextMessage {
  role: 'system';
  content: string;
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
  onToolCallStart: (value: { toolCallId: string; toolName: string }) => void;
  onToolCallArgs: (value: { toolCallId: string; delta: string }) => void;
  onToolCallEnd: (value: { toolCallId: string }) => void;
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

function toJsonPointer(key: string): string {
  return `/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;
}

function diffState(previous: AgUiState, next: AgUiState): JsonPatchOperation[] {
  const operations: JsonPatchOperation[] = [];
  for (const key of Object.keys(previous)) {
    if (!(key in next)) {
      operations.push({ op: 'remove', path: toJsonPointer(key) });
    }
  }
  for (const [key, value] of Object.entries(next)) {
    if (!(key in previous)) {
      operations.push({ op: 'add', path: toJsonPointer(key), value });
    } else if (JSON.stringify(previous[key]) !== JSON.stringify(value)) {
      operations.push({ op: 'replace', path: toJsonPointer(key), value });
    }
  }
  return operations;
}

function toContextMessages(
  context: RunAgentInput['context'] | undefined,
): SystemContextMessage[] {
  if (!context || context.length === 0) {
    return [];
  }
  return [
    {
      role: 'system',
      content: [
        'Context from the app the user is looking at:',
        ...context.map((entry) => `${entry.description}: ${entry.value}`),
      ].join('\n'),
    },
  ];
}

export class ExtendedMastraAgent extends AbstractAgent {
  override readonly agentId: string;
  readonly agent: Agent;
  readonly resourceId: string;
  readonly requestContext: RequestContext;
  readonly store: Store;
  readonly onToolEvent?: ToolEventListener;

  constructor(options: ExtendedLocalAgentOptions) {
    super({ agentId: options.agentId });
    this.agentId = options.agentId;
    this.agent = options.agent;
    this.resourceId = options.resourceId;
    this.requestContext = options.requestContext ?? new RequestContext();
    this.store = options.store ?? defaultStore;
    this.onToolEvent = options.onToolEvent;
  }

  override clone(): ExtendedMastraAgent {
    return new ExtendedMastraAgent({
      agentId: this.agentId,
      agent: this.agent,
      resourceId: this.resourceId,
      requestContext: this.requestContext,
      store: this.store,
      onToolEvent: this.onToolEvent,
    });
  }

  private notifyToolEvent(input: RunAgentInput, event: ToolEventInput): void {
    this.onToolEvent?.({
      ...event,
      threadId: input.threadId,
      runId: input.runId,
    });
  }

  private cachedToolName(
    threadId: string,
    toolCallId: string | undefined,
  ): string | undefined {
    return toolCallId
      ? this.store.get(
          createToolCallCacheKey(this.agentId, threadId, toolCallId),
        )?.toolName
      : undefined;
  }

  override run(input: RunAgentInput): ReturnType<AbstractAgent['run']> {
    return new Observable<BaseEvent>((observer) => {
      const assistantMessageId = randomUUID();
      const startedSteps = new Set<string>();
      const finishedSteps = new Set<string>();
      let state: AgUiState = { ...asRecord(input.state) };

      const updateState = (update: (current: AgUiState) => AgUiState): void => {
        const next = update(state);
        const delta = diffState(state, next);
        state = next;
        if (delta.length > 0) {
          observer.next({
            type: EventType.STATE_DELTA,
            delta,
          } as BaseEvent);
        }
      };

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
        this.notifyToolEvent(input, {
          type: 'call',
          toolCallId,
          toolName: event.toolName,
          side: 'server',
          args: event.args,
        });
        if (event.result !== undefined) {
          observer.next({
            type: EventType.TOOL_CALL_RESULT,
            toolCallId,
            content: JSON.stringify(event.result),
            messageId: randomUUID(),
            role: 'tool',
          } as BaseEvent);
          this.notifyToolEvent(input, {
            type: 'result',
            toolCallId,
            toolName: event.toolName,
            side: 'server',
            result: event.result,
          });
        }
      };

      const bridge: AgUiBridge = {
        emit: emitStep,
        emitToolCall,
        updateState,
      };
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
        onToolCallStart: ({ toolCallId, toolName }) => {
          observer.next({
            type: EventType.TOOL_CALL_START,
            parentMessageId: assistantMessageId,
            toolCallId,
            toolCallName: toolName,
          } as BaseEvent);
        },
        onToolCallArgs: ({ toolCallId, delta }) => {
          observer.next({
            type: EventType.TOOL_CALL_ARGS,
            toolCallId,
            delta,
          } as BaseEvent);
        },
        onToolCallEnd: ({ toolCallId }) => {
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
          this.notifyToolEvent(input, {
            type: 'paused',
            toolCallId: interrupt.toolCallId,
            toolName: interrupt.toolName,
            side: 'server',
            args: interrupt.args,
            payload: interrupt.suspendPayload,
          });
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
    const openToolCalls = new Map<string, string>();

    this.requestContext.set('ag-ui', { context: input.context });

    let activeToolCallId: string | undefined;
    let activeToolName: string | undefined;

    const closeOpenToolCalls = (): void => {
      for (const toolCallId of openToolCalls.keys()) {
        handlers.onToolCallEnd({ toolCallId });
      }
      openToolCalls.clear();
    };

    const finishRun = (): void => {
      closeOpenToolCalls();
      handlers.onRunFinished();
    };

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
          case 'tool-call-input-streaming-start': {
            const payload = (
              chunk as { payload: { toolCallId: string; toolName: string } }
            ).payload;
            if (!openToolCalls.has(payload.toolCallId)) {
              openToolCalls.set(payload.toolCallId, '');
              handlers.onToolCallStart({
                toolCallId: payload.toolCallId,
                toolName: payload.toolName,
              });
            }
            break;
          }
          case 'tool-call-delta': {
            const payload = (
              chunk as {
                payload: { toolCallId: string; argsTextDelta?: string };
              }
            ).payload;
            const streamed = openToolCalls.get(payload.toolCallId);
            if (streamed !== undefined && payload.argsTextDelta) {
              openToolCalls.set(
                payload.toolCallId,
                streamed + payload.argsTextDelta,
              );
              handlers.onToolCallArgs({
                toolCallId: payload.toolCallId,
                delta: payload.argsTextDelta,
              });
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
            const streamed = openToolCalls.get(payload.toolCallId);
            if (streamed === undefined) {
              handlers.onToolCallStart({
                toolCallId: payload.toolCallId,
                toolName: payload.toolName,
              });
            }
            if (!streamed) {
              handlers.onToolCallArgs({
                toolCallId: payload.toolCallId,
                delta: JSON.stringify(payload.args ?? {}),
              });
            }
            openToolCalls.delete(payload.toolCallId);
            handlers.onToolCallEnd({ toolCallId: payload.toolCallId });
            this.notifyToolEvent(input, {
              type: 'call',
              toolCallId: payload.toolCallId,
              toolName: payload.toolName,
              side: clientToolNames.has(payload.toolName)
                ? 'browser'
                : 'server',
              args: payload.args,
            });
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
            closeOpenToolCalls();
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
              chunk as {
                payload: {
                  toolCallId: string;
                  toolName?: string;
                  result: unknown;
                };
              }
            ).payload;
            activeToolCallId = undefined;
            activeToolName = undefined;
            handlers.onToolResultPart({
              toolCallId: payload.toolCallId,
              result: payload.result,
            });
            this.notifyToolEvent(input, {
              type: 'result',
              toolCallId: payload.toolCallId,
              toolName:
                payload.toolName ??
                this.cachedToolName(input.threadId, payload.toolCallId),
              side: 'server',
              result: payload.result,
            });
            break;
          }
          case 'tripwire': {
            const reason =
              (chunk as { payload?: { reason?: string } }).payload?.reason ??
              'The request was blocked by a guardrail.';
            handlers.onTextPart(reason, assistantMessageId);
            finishRun();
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
              finishRun();
              return;
            }
            closeOpenToolCalls();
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
            finishRun();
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
      finishRun();
    } catch (error) {
      if (activeToolCallId) {
        finalizeActiveToolCall(
          activeToolCallId,
          activeToolName,
          clientToolNames,
          handlers,
          error instanceof Error ? error.message : 'Tool execution failed.',
        );
        finishRun();
        return;
      }
      closeOpenToolCalls();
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
    const context = toContextMessages(input.context);

    if (interrupt) {
      this.notifyToolEvent(input, {
        type: 'resumed',
        toolCallId: interrupt.toolCallId,
        toolName: this.cachedToolName(input.threadId, interrupt.toolCallId),
        side: 'server',
        payload: resumeEntry?.payload,
      });
    }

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
        context,
        requestContext: this.requestContext,
      });
    }

    return this.agent.stream(messages, {
      memory: this.agent.hasOwnMemory() ? memory : undefined,
      runId: input.runId,
      clientTools,
      context,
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
  onToolEvent?: ToolEventListener;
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
    onToolEvent: options.onToolEvent,
  });
}
