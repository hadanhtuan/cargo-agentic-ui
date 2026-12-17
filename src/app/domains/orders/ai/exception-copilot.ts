import { type Interrupt } from '@ag-ui/core';
import { computed, inject, Injectable } from '@angular/core';
import { type Message } from '@copilotkit/angular';

import {
  ChatRegistry,
  type ChatSuggestion,
} from '../../shared/ui-assistant/chat-registry';
import { getPendingInterrupts } from '../../shared/util-copilotkit/agent-store-helper';
import { ToolLabels } from '../../shared/util-copilotkit/tool-labels';
import {
  type AgentActivity,
  type AgentFindings,
  type Booking,
} from '../data/order';
import { OrderStore } from '../data/order-store';
import { CARGO_AGENT_ID, injectCargoAgentStore } from './cargo-agent-store';
import { DIAGNOSIS_STEP_TOOLS } from './renderers/diagnosis-card';

function readState(state: unknown): Record<string, unknown> {
  return state && typeof state === 'object'
    ? (state as Record<string, unknown>)
    : {};
}

function readBookings(state: unknown): Readonly<Record<string, Booking>> {
  const bookings = readState(state)['bookings'];
  return bookings && typeof bookings === 'object'
    ? (bookings as Record<string, Booking>)
    : {};
}

function readFindings(state: unknown): AgentFindings | null {
  const findings = readState(state)['findings'] as
    Partial<AgentFindings> | undefined;
  return typeof findings?.orderId === 'string'
    ? {
        orderId: findings.orderId,
        tracking: findings.tracking ?? null,
        stock: findings.stock ?? null,
      }
    : null;
}

function parseArgs(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function plainText(markdown: string): string {
  return markdown.replace(/[*_`#>]/g, '').replace(/\s+/g, ' ').trim();
}

function lastAnswer(messages: readonly Message[]): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== 'assistant') {
      continue;
    }
    const widget = (message.toolCalls ?? []).find(
      (call) => call.function.name === 'messageWidget',
    );
    const text = widget
      ? parseArgs(widget.function.arguments)['text']
      : message.content;
    if (typeof text === 'string' && text.trim()) {
      return plainText(text);
    }
  }
  return null;
}

function interruptTitle(interrupt: Interrupt): string {
  const title = (
    interrupt.metadata as { suspendPayload?: { title?: unknown } } | undefined
  )?.suspendPayload?.title;
  return typeof title === 'string' ? title : 'booking draft';
}

@Injectable({ providedIn: 'root' })
export class ExceptionCopilot {
  private readonly chatRegistry = inject(ChatRegistry);
  private readonly orders = inject(OrderStore);
  private readonly toolLabels = inject(ToolLabels);

  readonly store = injectCargoAgentStore();

  readonly isRunning = computed(() => this.store().isRunning());

  readonly bookings = computed(() => readBookings(this.store().state()));

  readonly activity = computed<AgentActivity>(() => {
    const findings = readFindings(this.store().state());
    const messages = this.store().messages();
    if (this.isRunning()) {
      return { status: 'working', line: this.currentStep(messages), findings };
    }
    const interrupt = getPendingInterrupts(this.store)[0];
    if (interrupt) {
      return {
        status: 'waiting',
        line: `Waiting for your approval · ${interruptTitle(interrupt)}`,
        findings,
      };
    }
    const line = lastAnswer(messages);
    return { status: line ? 'done' : 'idle', line, findings };
  });

  private readonly suggestions = computed<ChatSuggestion[]>(() => {
    const top = this.orders.topExposure();
    const suggestions: ChatSuggestion[] = [
      {
        label: 'Which key accounts are late?',
        prompt: 'Which key accounts are late?',
      },
    ];
    if (top) {
      suggestions.push(
        {
          label: `Get ${top.id} to the customer on time.`,
          prompt: `Get ${top.id} to the customer on time.`,
        },
        {
          label: `Why is ${top.id} late, and what can I do?`,
          prompt: `Why is ${top.id} late, and what can I do?`,
        },
      );
    }
    return suggestions;
  });

  init(): void {
    this.chatRegistry.setChat({
      store: this.store,
      agentId: CARGO_AGENT_ID,
      suggestions: this.suggestions,
      hiddenToolNames: DIAGNOSIS_STEP_TOOLS,
      onReset: () => {
        this.orders.focus(null);
        this.orders.clearFilter();
      },
    });
  }

  private currentStep(messages: readonly Message[]): string {
    const answered = new Set(
      messages.flatMap((message) =>
        message.role === 'tool' ? [message.toolCallId] : [],
      ),
    );
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message.role === 'user') {
        break;
      }
      if (message.role !== 'assistant') {
        continue;
      }
      const pending = (message.toolCalls ?? []).filter(
        (call) => !answered.has(call.id),
      );
      const call = pending[pending.length - 1];
      if (call) {
        const label = this.toolLabels.describe(
          call.function.name,
          parseArgs(call.function.arguments),
          false,
        );
        return `${label}…`;
      }
      if (typeof message.content === 'string' && message.content.trim()) {
        return plainText(message.content);
      }
    }
    return 'Thinking…';
  }
}
