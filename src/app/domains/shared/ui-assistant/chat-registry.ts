import { Injectable, type Signal, signal } from '@angular/core';
import { type AgentStore } from '@copilotkit/angular';

export interface ChatSuggestion {
  label: string;
  prompt: string;
}

export interface ContextChip {
  label: string;
  highlighted?: boolean;
}

export interface ChatInfo {
  store: Signal<AgentStore>;
  agentId: string;
  greeting: Signal<string>;
  suggestions: Signal<readonly ChatSuggestion[]>;
  contextChips: Signal<readonly ContextChip[]>;
  composerTag: Signal<string | null>;
  hiddenToolNames: ReadonlySet<string>;
  onReset?: () => void;
}

@Injectable({ providedIn: 'root' })
export class ChatRegistry {
  private readonly _chat = signal<ChatInfo | null>(null);

  readonly chat = this._chat.asReadonly();
  readonly collapsed = signal(false);

  setChat(info: ChatInfo): void {
    this._chat.set(info);
  }

  clearChat(): void {
    this._chat.set(null);
  }

  open(): void {
    this.collapsed.set(false);
  }

  toggle(): void {
    this.collapsed.update((collapsed) => !collapsed);
  }
}
