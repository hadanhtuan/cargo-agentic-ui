import { type Interrupt } from '@ag-ui/core';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CopilotKit, type Message } from '@copilotkit/angular';

import { Icon } from '../../ui-common/icon';
import {
  getAgentMessages,
  getPendingInterrupts,
  reset,
  resumeInterrupt,
  sendMessage,
  stop,
} from '../../util-copilotkit/agent-store-helper';
import {
  ChatMessages,
  type ResumeInterruptEvent,
} from '../chat-messages/chat-messages';
import { ChatRegistry, type ChatSuggestion } from '../chat-registry';
import { CopilotLabel } from '../copilot-label';

type PanelStatus = 'ready' | 'working' | 'waiting';

@Component({
  selector: 'app-copilot-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, ChatMessages, CopilotLabel, Icon],
  templateUrl: './copilot-panel.html',
  styleUrl: './copilot-panel.css',
  host: {
    '[class.collapsed]': 'collapsed()',
  },
})
export class CopilotPanel {
  private readonly chatRegistry = inject(ChatRegistry);
  private readonly copilotKit = inject(CopilotKit);

  private readonly thread = viewChild<ElementRef<HTMLElement>>('thread');
  private readonly composer =
    viewChild<ElementRef<HTMLTextAreaElement>>('composer');

  protected readonly chat = this.chatRegistry.chat;
  protected readonly collapsed = this.chatRegistry.collapsed;
  protected readonly draft = signal('');

  protected readonly messages = computed<Message[]>(() => {
    const chat = this.chat();
    return chat ? getAgentMessages(chat.store, chat.agentId) : [];
  });

  protected readonly interrupts = computed<Interrupt[]>(() => {
    const chat = this.chat();
    return chat ? getPendingInterrupts(chat.store) : [];
  });

  protected readonly isRunning = computed(
    () => this.chat()?.store().isRunning() ?? false,
  );

  protected readonly status = computed<PanelStatus>(() => {
    if (this.interrupts().length > 0) {
      return 'waiting';
    }
    return this.isRunning() ? 'working' : 'ready';
  });

  protected readonly statusText = computed(() => {
    switch (this.status()) {
      case 'waiting':
        return 'Waiting for your approval';
      case 'working':
        return 'Working…';
      default:
        return 'Ready';
    }
  });

  protected readonly showSuggestions = computed(
    () => this.messages().length === 0 && !this.isRunning(),
  );

  protected readonly placeholder = computed(() =>
    this.messages().length === 0
      ? 'Ask about orders, shipments, customers…'
      : 'Ask a follow-up…',
  );

  constructor() {
    afterRenderEffect(() => {
      this.messages();
      this.interrupts();
      this.isRunning();
      const thread = this.thread()?.nativeElement;
      if (thread) {
        thread.scrollTop = thread.scrollHeight;
      }
    });
  }

  protected toggle(): void {
    this.chatRegistry.toggle();
    if (!this.collapsed()) {
      queueMicrotask(() => this.composer()?.nativeElement.focus());
    }
  }

  protected newConversation(): void {
    const chat = this.chat();
    if (!chat) {
      return;
    }
    reset(chat.store);
    chat.onReset?.();
    this.draft.set('');
  }

  protected ask(suggestion: ChatSuggestion): void {
    this.send(suggestion.prompt);
  }

  protected submit(): void {
    const text = this.draft().trim();
    if (!text || this.isRunning()) {
      return;
    }
    this.draft.set('');
    this.send(text);
  }

  protected onComposerKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.submit();
    }
  }

  protected stopRun(): void {
    const chat = this.chat();
    if (chat) {
      stop(chat.store);
    }
  }

  protected onResumeInterrupt(event: ResumeInterruptEvent): void {
    const chat = this.chat();
    if (chat) {
      void resumeInterrupt(this.copilotKit, chat.store, {
        [event.interruptId]: { status: 'resolved', payload: event.payload },
      });
    }
  }

  private send(text: string): void {
    const chat = this.chat();
    if (chat) {
      void sendMessage(this.copilotKit, chat.store, text);
    }
  }
}
