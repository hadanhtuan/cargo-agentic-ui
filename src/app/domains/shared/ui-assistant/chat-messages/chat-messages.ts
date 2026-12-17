import { type Interrupt } from '@ag-ui/core';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  signal,
} from '@angular/core';
import { type Message, RenderToolCalls } from '@copilotkit/angular';
import { MarkdownComponent } from 'ngx-markdown';

import { Icon } from '../../ui-common/icon';

type AssistantMessage = Extract<Message, { role: 'assistant' }>;

interface ToolCallView {
  id: string;
  message: AssistantMessage;
}

interface MessageView {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  toolCalls: ToolCallView[];
}

export interface ApprovalItem {
  label: string;
  value: string;
}

export interface InterruptOption {
  id: string;
  label: string;
  payload: Record<string, unknown>;
  variant?: 'primary' | 'default';
}

interface SuspendCall {
  tool?: unknown;
  args?: unknown;
}

interface SuspendPayload {
  title?: unknown;
  message?: unknown;
  items?: unknown;
  options?: unknown;
  call?: SuspendCall;
}

interface InterruptMetadata {
  toolName?: unknown;
  args?: unknown;
  suspendPayload?: SuspendPayload;
}

interface InterruptView {
  id: string;
  toolName: string;
  call: string;
  title: string;
  message: string;
  items: ApprovalItem[];
  options: InterruptOption[];
}

export interface ResumeInterruptEvent {
  interruptId: string;
  payload: Record<string, unknown>;
}

const DEFAULT_OPTIONS: InterruptOption[] = [
  {
    id: 'approve',
    label: 'Approve',
    payload: { approved: true },
    variant: 'primary',
  },
  { id: 'reject', label: 'Reject', payload: { approved: false } },
];

@Component({
  selector: 'app-chat-messages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RenderToolCalls, MarkdownComponent, Icon],
  templateUrl: './chat-messages.html',
  styleUrl: './chat-messages.css',
})
export class ChatMessages {
  readonly messages = input.required<Message[]>();
  readonly agentId = input.required<string>();
  readonly pending = input(false);
  readonly pendingInterrupts = input<Interrupt[]>([]);
  readonly hiddenToolNames = input<ReadonlySet<string>>(new Set());
  readonly resumeInterrupt = output<ResumeInterruptEvent>();

  private readonly resolvedInterruptId = signal<string | null>(null);

  protected readonly views = computed(() =>
    toMessageViews(this.messages(), this.hiddenToolNames()),
  );

  protected readonly interrupts = computed(() =>
    toInterruptViews(this.pendingInterrupts(), this.resolvedInterruptId()),
  );

  protected readonly showTyping = computed(
    () => this.pending() && this.interrupts().length === 0,
  );

  protected resolve(interruptId: string, option: InterruptOption): void {
    this.resolvedInterruptId.set(interruptId);
    this.resumeInterrupt.emit({ interruptId, payload: option.payload });
  }
}

function toMessageViews(
  messages: Message[],
  hiddenToolNames: ReadonlySet<string>,
): MessageView[] {
  return messages
    .filter(
      (message) => message.role === 'user' || message.role === 'assistant',
    )
    .map((message): MessageView => ({
      id: message.id,
      role: message.role === 'user' ? 'user' : 'assistant',
      text: toMessageText(message),
      toolCalls:
        message.role === 'assistant'
          ? (message.toolCalls ?? [])
              .filter(
                (toolCall) => !hiddenToolNames.has(toolCall.function.name),
              )
              .map((toolCall) => ({
                id: toolCall.id,
                message: { ...message, toolCalls: [toolCall] },
              }))
          : [],
    }));
}

function toMessageText(message: Message): string {
  const content =
    message.role === 'assistant' || message.role === 'user'
      ? (message.content ?? '')
      : '';
  if (typeof content === 'string') {
    return content.trim();
  }
  return content
    .filter((part) => part.type === 'text')
    .map((part) => (part as { text: string }).text)
    .join(' ')
    .trim();
}

function toApprovalItems(value: unknown): ApprovalItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(
    (item): item is ApprovalItem =>
      typeof item?.label === 'string' && typeof item?.value === 'string',
  );
}

function toOptions(value: unknown): InterruptOption[] {
  if (!Array.isArray(value) || value.length === 0) {
    return DEFAULT_OPTIONS;
  }
  return value as InterruptOption[];
}

function toCallText(toolName: string, args: unknown): string {
  return `${toolName}(${JSON.stringify(args ?? {})})`;
}

function toInterruptViews(
  pending: Interrupt[],
  resolvedId: string | null,
): InterruptView[] {
  const interrupt = pending[0];
  if (!interrupt || interrupt.id === resolvedId) {
    return [];
  }
  const metadata = interrupt.metadata as InterruptMetadata | undefined;
  const payload = metadata?.suspendPayload;
  const toolName =
    typeof metadata?.toolName === 'string' ? metadata.toolName : 'tool';
  return [
    {
      id: interrupt.id,
      toolName,
      call:
        typeof payload?.call?.tool === 'string'
          ? toCallText(payload.call.tool, payload.call.args)
          : toCallText(toolName, metadata?.args),
      title:
        typeof payload?.title === 'string' ? payload.title : 'Approval needed',
      message:
        typeof payload?.message === 'string'
          ? payload.message
          : (interrupt.message ?? 'Copilot waits here until you decide.'),
      items: toApprovalItems(payload?.items),
      options: toOptions(payload?.options),
    },
  ];
}
