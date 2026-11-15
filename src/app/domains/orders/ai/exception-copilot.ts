import { computed, inject, Injectable } from '@angular/core';
import { CopilotKit } from '@copilotkit/angular';

import {
  ChatRegistry,
  type ChatSuggestion,
  type ContextChip,
} from '../../shared/ui-assistant/chat-registry';
import { sendMessage } from '../../shared/util-copilotkit/agent-store-helper';
import { OrderStore } from '../data/order-store';
import {
  EXCEPTION_AGENT_ID,
  injectExceptionAgentStore,
} from './exception-agent-store';
import { DIAGNOSIS_STEP_TOOLS } from './renderers/diagnosis-card';

@Injectable({ providedIn: 'root' })
export class ExceptionCopilot {
  private readonly copilotKit = inject(CopilotKit);
  private readonly chatRegistry = inject(ChatRegistry);
  private readonly orders = inject(OrderStore);

  readonly store = injectExceptionAgentStore();

  readonly isRunning = computed(() => this.store().isRunning());

  private readonly greeting = computed(() => {
    if (this.orders.error()) {
      return 'I cannot reach the order service yet. Start the AI server (npm run ai-server) and reload the page.';
    }
    if (this.orders.orders().length === 0) {
      return 'Morning. Loading today’s exceptions…';
    }
    const kpis = this.orders.kpis();
    if (kpis.atRisk === 0) {
      return 'Morning. No orders are at risk right now.';
    }
    return `Morning. ${kpis.atRisk} orders are at risk this week, ${kpis.keyAtRisk} of them for key accounts. Where should we start?`;
  });

  private readonly suggestions = computed<ChatSuggestion[]>(() => {
    const top = this.orders.topExposure();
    const suggestions: ChatSuggestion[] = [
      {
        label: 'Which key-account orders will miss their date?',
        prompt: 'Which key-account orders will miss their promised date?',
      },
    ];
    if (top) {
      suggestions.push({
        label: `Why is ${top.id} late, and what can I do?`,
        prompt: `Why is ${top.id} late, and what can I do?`,
      });
    }
    return suggestions;
  });

  private readonly contextChips = computed<ContextChip[]>(() => {
    const filter = this.orders.filter();
    const visible = this.orders.visibleOrders().length;
    const chips: ContextChip[] = [
      { label: 'Exception desk' },
      {
        label: filter
          ? `${visible} orders · ${filter.label}`
          : `${visible} orders`,
      },
    ];
    const focusedId = this.orders.focusedId();
    if (focusedId) {
      chips.push({ label: focusedId, highlighted: true });
    }
    return chips;
  });

  private readonly composerTag = computed(() => {
    const focusedId = this.orders.focusedId();
    return focusedId ? `@${focusedId}` : null;
  });

  init(): void {
    this.chatRegistry.setChat({
      store: this.store,
      agentId: EXCEPTION_AGENT_ID,
      greeting: this.greeting,
      suggestions: this.suggestions,
      contextChips: this.contextChips,
      composerTag: this.composerTag,
      hiddenToolNames: DIAGNOSIS_STEP_TOOLS,
      onReset: () => this.orders.focus(null),
    });
  }

  investigate(orderId: string): void {
    if (this.isRunning()) {
      return;
    }
    this.orders.focus(orderId);
    this.chatRegistry.open();
    void sendMessage(
      this.copilotKit,
      this.store,
      `Why is ${orderId} late, and what can I do?`,
    );
  }
}
