import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  type AngularToolCall,
  CopilotKit,
  type ToolRenderer,
} from '@copilotkit/angular';
import { z } from 'zod';

import { ChatRegistry } from '../../../shared/ui-assistant/chat-registry';
import { Icon } from '../../../shared/ui-common/icon';
import { DayPipe, EuroPipe } from '../../../shared/util-common/format';
import { sendMessage } from '../../../shared/util-copilotkit/agent-store-helper';
import { createFrontendTool } from '../../../shared/util-copilotkit/tool-definition';
import { type RecoveryKind } from '../../data/order';
import { OrderStore } from '../../data/order-store';

const recoveryOptionSchema = z.object({
  kind: z.enum(['split', 'air', 'expedite', 'reschedule']),
  title: z.string(),
  description: z.string(),
  arrives: z.string().describe('YYYY-MM-DD'),
  extraCost: z.number().describe('EUR'),
  penalty: z.number().describe('Remaining SLA penalty in EUR'),
  recommended: z.boolean(),
});

export type RecoveryOption = z.infer<typeof recoveryOptionSchema>;

const recoveryOptionsWidgetSchema = z.object({
  orderId: z.string(),
  options: z.array(recoveryOptionSchema),
});

export type RecoveryOptionsWidgetArgs = z.infer<
  typeof recoveryOptionsWidgetSchema
>;

const COUNT_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five'];

@Component({
  selector: 'app-recovery-options-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, DayPipe, EuroPipe],
  template: `
    <div class="options">
      <span class="intro">{{ intro() }}</span>
      @for (option of options(); track $index) {
        <div
          class="option"
          [class.chosen]="chosen() === option.kind"
          [class.dimmed]="chosen() !== null && chosen() !== option.kind">
          <div class="option-head">
            <span class="option-title">{{ option.title }}</span>
            @if (option.recommended) {
              <span class="badge-ai">Recommended</span>
            }
          </div>
          <p class="option-desc">{{ option.description }}</p>
          <div class="facts">
            <div>
              <div class="fact-label">Arrives</div>
              <div class="fact-value">{{ option.arrives | day }}</div>
            </div>
            <div>
              <div class="fact-label">Extra cost</div>
              <div class="fact-value tabular">
                {{ option.extraCost | euro }}
              </div>
            </div>
            <div>
              <div class="fact-label">Penalty</div>
              <div class="fact-value tabular">
                {{ option.penalty ? (option.penalty | euro) : 'None' }}
              </div>
            </div>
          </div>
          @if (chosen() === option.kind) {
            <span class="your-choice">
              <app-icon name="check" [size]="14" [strokeWidth]="2" />
              Your choice
            </span>
          } @else {
            <button
              type="button"
              class="btn btn-sm choose"
              [disabled]="!canChoose()"
              (click)="choose(option)">
              Choose this
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .options {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .intro {
      font-size: 13px;
      color: var(--text-2);
    }

    .option {
      border: 1px solid var(--line);
      background: var(--surface);
      border-radius: 12px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      transition:
        opacity 0.2s ease,
        border-color 0.2s ease;
    }

    .option.chosen {
      border-color: var(--ai);
    }

    .option.dimmed {
      opacity: 0.55;
    }

    .option-head {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .option-title {
      font-weight: 600;
      font-size: 13.5px;
    }

    .option-desc {
      font-size: 12.5px;
      color: var(--text-2);
      text-wrap: pretty;
    }

    .facts {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      font-size: 12px;
    }

    .fact-label {
      color: var(--text-3);
    }

    .fact-value {
      font-weight: 500;
    }

    .choose {
      align-self: flex-start;
    }

    .your-choice {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--ai-text);
    }
  `,
})
export class RecoveryOptionsWidget implements ToolRenderer<RecoveryOptionsWidgetArgs> {
  private readonly copilotKit = inject(CopilotKit);
  private readonly chatRegistry = inject(ChatRegistry);
  private readonly orders = inject(OrderStore);

  readonly toolCall =
    input.required<AngularToolCall<RecoveryOptionsWidgetArgs>>();

  protected readonly chosen = signal<RecoveryKind | null>(null);

  protected readonly orderId = computed(
    () => this.toolCall().args.orderId ?? '',
  );

  protected readonly options = computed<Partial<RecoveryOption>[]>(
    () => this.toolCall().args.options ?? [],
  );

  protected readonly intro = computed(() => {
    const count = this.options().length;
    const word = COUNT_WORDS[count] ?? String(count);
    return count === 1 ? 'One way to recover:' : `${word} ways to recover:`;
  });

  private readonly isRunning = computed(
    () => this.chatRegistry.chat()?.store().isRunning() ?? false,
  );

  private readonly recovered = computed(
    () => !!this.orders.findOrder(this.orderId())?.recovery,
  );

  protected readonly canChoose = computed(
    () =>
      this.toolCall().status === 'complete' &&
      !this.isRunning() &&
      !this.recovered(),
  );

  protected choose(option: Partial<RecoveryOption>): void {
    const chat = this.chatRegistry.chat();
    if (!chat || !option.kind || !this.canChoose()) {
      return;
    }
    this.chosen.set(option.kind);
    void sendMessage(
      this.copilotKit,
      chat.store,
      `Go with ${option.title} for ${this.orderId()}.`,
    );
  }
}

export const recoveryOptionsWidget = createFrontendTool({
  name: 'recoveryOptionsWidget',
  description: `
    Cards with the ways to recover a delayed order. The user picks one with
    "Choose this", which sends you a message like
    "Go with Split shipment for SO-10482.". Fill it from the diagnoseDelay
    result "options" and keep every value as it is.
  `,
  parameters: recoveryOptionsWidgetSchema,
  component: RecoveryOptionsWidget,
  followUp: false,
  handler: async () => ({ shown: true }),
});
