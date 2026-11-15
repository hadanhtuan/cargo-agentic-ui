import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { type AngularToolCall, type ToolRenderer } from '@copilotkit/angular';
import { z } from 'zod';

import { Icon } from '../../../shared/ui-common/icon';
import { createRenderToolCall } from '../../../shared/util-copilotkit/tool-definition';
import { recoveryToolFor } from '../../data/order';
import { OrderClient } from '../../data/order-client';
import { OrderStore } from '../../data/order-store';

const recoveryArgsSchema = z.object({
  orderId: z.string(),
});

export type RecoveryArgs = z.infer<typeof recoveryArgsSchema>;

interface RecoveryResult {
  ok: boolean;
  result: string;
  code?: string;
  orderId?: string;
  title?: string;
  bookingReference?: string;
  summary?: string;
}

type CardState = 'pending' | 'booked' | 'undone' | 'rejected' | 'failed';

function parseResult(value: string | undefined): RecoveryResult | undefined {
  if (!value) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value) as Partial<RecoveryResult> | null;
    return typeof parsed?.ok === 'boolean' && typeof parsed.result === 'string'
      ? (parsed as RecoveryResult)
      : undefined;
  } catch {
    return { ok: false, result: value, code: 'INVALID_RESULT' };
  }
}

@Component({
  selector: 'app-recovery-result-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    @let outcome = result();
    @switch (state()) {
      @case ('booked') {
        <div class="result fade-in">
          <span class="result-icon ok"
            ><app-icon name="checkCircle" [size]="18" [strokeWidth]="2"
          /></span>
          <div class="result-text">
            <span class="result-title">{{ outcome?.title }} booked</span>
            <span class="result-sub"
              >Booking {{ outcome?.bookingReference }} ·
              {{ outcome?.summary }}</span
            >
          </div>
          <button
            type="button"
            class="btn btn-sm undo"
            [disabled]="undoing()"
            (click)="undo()">
            <app-icon name="undo" [size]="13" [strokeWidth]="2" />
            {{ undoing() ? 'Undoing…' : 'Undo' }}
          </button>
        </div>
      }
      @case ('undone') {
        <div class="tool-row">
          <app-icon name="undo" [size]="14" [strokeWidth]="2" />
          <span
            >Undone · {{ outcome?.orderId }} is back on its original plan</span
          >
          <span class="tool-name">{{ toolName() }} · undone</span>
        </div>
      }
      @case ('rejected') {
        <div class="tool-row">
          <app-icon name="close" [size]="14" [strokeWidth]="2" />
          <span>Rejected by you · nothing was booked</span>
          <span class="tool-name">{{ toolName() }} · server</span>
        </div>
      }
      @case ('failed') {
        <div class="tool-row failed">
          <app-icon name="alert" [size]="14" [strokeWidth]="2" />
          <span>{{ outcome?.result }}</span>
          <span class="tool-name">{{ toolName() }} · server</span>
        </div>
      }
    }
    @if (undoError()) {
      <p class="undo-error" role="alert">{{ undoError() }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    :host:empty {
      display: none;
    }

    .result {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      border-radius: 12px;
      padding: 12px 14px;
    }

    .result-icon {
      margin-top: 1px;
    }

    .ok {
      color: var(--ok);
    }

    .result-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .result-title {
      font-weight: 600;
      font-size: 13.5px;
    }

    .result-sub {
      font-size: 12.5px;
      color: var(--text-2);
    }

    .undo {
      margin-left: auto;
      flex: 0 0 auto;
    }

    .failed {
      color: var(--late);
    }

    .undo-error {
      font-size: 12.5px;
      color: var(--late);
    }
  `,
})
export class RecoveryResultCard implements ToolRenderer<RecoveryArgs> {
  private readonly client = inject(OrderClient);
  private readonly orders = inject(OrderStore);

  readonly toolCall = input.required<AngularToolCall<RecoveryArgs>>();

  protected readonly undoing = signal(false);
  protected readonly undone = signal(false);
  protected readonly undoError = signal<string | null>(null);

  protected readonly toolName = computed(() => this.toolCall().name ?? '');

  protected readonly result = computed(() =>
    this.toolCall().status === 'complete'
      ? parseResult(this.toolCall().result)
      : undefined,
  );

  protected readonly state = computed<CardState>(() => {
    const result = this.result();
    if (!result || result.code === 'AWAITING_APPROVAL') {
      return 'pending';
    }
    if (result.ok) {
      return this.undone() ? 'undone' : 'booked';
    }
    return result.code === 'USER_REJECTED' ? 'rejected' : 'failed';
  });

  protected async undo(): Promise<void> {
    const orderId = this.result()?.orderId ?? this.toolCall().args.orderId;
    if (!orderId) {
      return;
    }
    this.undoing.set(true);
    this.undoError.set(null);
    try {
      this.orders.upsert(await this.client.undoRecovery(orderId), false);
      this.undone.set(true);
    } catch {
      this.undoError.set(`Could not undo the recovery for ${orderId}.`);
    } finally {
      this.undoing.set(false);
    }
  }
}

export const recoveryResultCards = (
  ['split', 'expedite', 'reschedule'] as const
).map((kind) =>
  createRenderToolCall({
    name: recoveryToolFor(kind),
    args: recoveryArgsSchema,
    component: RecoveryResultCard,
  }),
);
