import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { type AngularToolCall, type ToolRenderer } from '@copilotkit/angular';
import { z } from 'zod';

import { EuroPipe } from '../../../shared/util-common/format';
import { createFrontendTool } from '../../../shared/util-copilotkit/tool-definition';

const lineStopRiskSchema = z.enum(['likely', 'possible', 'unlikely']);

export type LineStopRisk = z.infer<typeof lineStopRiskSchema>;

const impactWidgetSchema = z.object({
  orderId: z.string(),
  penalty: z.number().describe('SLA penalty in EUR if nothing changes'),
  penaltyRule: z.string(),
  lineStopRisk: lineStopRiskSchema,
  customerNeed: z.string(),
  slaTier: z.string(),
  keyAccount: z.boolean(),
});

export type ImpactWidgetArgs = z.infer<typeof impactWidgetSchema>;

const LINE_STOP_LABELS: Record<LineStopRisk, string> = {
  likely: 'Likely',
  possible: 'Possible',
  unlikely: 'Unlikely',
};

@Component({
  selector: 'app-impact-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EuroPipe],
  template: `
    @let args = toolCall().args;
    <div class="card">
      <span class="eyebrow">Impact if nothing changes</span>
      <div class="stats">
        <div class="stat">
          <span class="stat-label">SLA penalty</span>
          <span class="stat-value tabular">{{ args.penalty | euro }}</span>
          <span class="stat-sub">{{ args.penaltyRule }}</span>
        </div>
        <div class="stat">
          <span class="stat-label">Line stop</span>
          <span class="stat-value risk-{{ lineStop() }}">{{
            lineStopLabel()
          }}</span>
          <span class="stat-sub">{{ args.customerNeed }}</span>
        </div>
        <div class="stat">
          <span class="stat-label">Account</span>
          <span class="stat-value">{{
            args.keyAccount ? 'Key' : 'Standard'
          }}</span>
          <span class="stat-sub">{{ args.slaTier }} SLA</span>
        </div>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
    }

    .stat {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }

    .stat-label {
      font-size: 12px;
      color: var(--text-3);
    }

    .stat-value {
      font-size: 17px;
      font-weight: 600;
    }

    .stat-sub {
      font-size: 11.5px;
      color: var(--text-3);
    }

    .risk-likely {
      color: var(--late);
    }

    .risk-possible {
      color: var(--risk);
    }
  `,
})
export class ImpactWidget implements ToolRenderer<ImpactWidgetArgs> {
  readonly toolCall = input.required<AngularToolCall<ImpactWidgetArgs>>();

  protected readonly lineStop = computed<LineStopRisk>(
    () => this.toolCall().args.lineStopRisk ?? 'unlikely',
  );

  protected readonly lineStopLabel = computed(
    () => LINE_STOP_LABELS[this.lineStop()],
  );
}

export const impactWidget = createFrontendTool({
  name: 'impactWidget',
  description: `
    Card with the impact of a delayed order if nothing changes: SLA penalty,
    line-stop risk at the customer and the account tier. Fill it from the
    diagnoseDelay result "impact".
  `,
  parameters: impactWidgetSchema,
  component: ImpactWidget,
  followUp: false,
  handler: async () => ({ shown: true }),
});
