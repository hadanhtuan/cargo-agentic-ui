import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { type AngularToolCall, type ToolRenderer } from '@copilotkit/angular';
import { MarkdownComponent } from 'ngx-markdown';
import { z } from 'zod';

import { StatusChip } from '../../../shared/ui-common/status-chip';
import { ShortDatePipe } from '../../../shared/util-common/format';
import { createFrontendTool } from '../../../shared/util-copilotkit/tool-definition';

const timelineEntrySchema = z.object({
  date: z.string().describe('YYYY-MM-DD'),
  label: z.string(),
  state: z.enum(['done', 'alert', 'promise', 'future']),
});

export type TimelineEntry = z.infer<typeof timelineEntrySchema>;

const rootCauseWidgetSchema = z.object({
  orderId: z.string(),
  cause: z.string().describe('Short root cause label, e.g. "Customs hold"'),
  summary: z
    .string()
    .describe('The root cause summary from diagnoseDelay, Markdown allowed'),
  timeline: z.array(timelineEntrySchema),
});

export type RootCauseWidgetArgs = z.infer<typeof rootCauseWidgetSchema>;

@Component({
  selector: 'app-root-cause-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MarkdownComponent, StatusChip, ShortDatePipe],
  template: `
    <div class="card">
      <div class="head">
        <span class="eyebrow">Root cause</span>
        @if (cause()) {
          <app-status-chip tone="late" [label]="cause()" />
        }
      </div>
      <markdown class="md summary" [data]="summary()" />
      @if (timeline().length > 0) {
        <ol class="timeline">
          @for (entry of timeline(); track $index) {
            <li>
              <span class="dot dot-{{ entry.state ?? 'future' }}"></span>
              <span class="date mono">{{ entry.date | shortDate }}</span>
              <span class="label label-{{ entry.state ?? 'future' }}">{{
                entry.label
              }}</span>
            </li>
          }
        </ol>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .summary {
      font-size: 13.5px;
      text-wrap: pretty;
    }

    .timeline {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    li {
      display: grid;
      grid-template-columns: 14px 50px 1fr;
      align-items: center;
      gap: 8px;
      padding: 3px 0;
    }

    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
    }

    .dot-done {
      background: var(--text-3);
    }

    .dot-alert {
      background: var(--late);
      box-shadow: 0 0 0 3px var(--late-bg);
    }

    .dot-promise {
      border: 2px solid var(--risk);
    }

    .dot-future {
      border: 1.5px dashed var(--text-3);
    }

    .date {
      font-size: 11.5px;
      color: var(--text-3);
    }

    .label {
      font-size: 13px;
      color: var(--text-2);
    }

    .label-alert {
      color: var(--late);
    }

    .label-promise {
      color: var(--risk);
    }

    .label-future {
      color: var(--text-3);
    }
  `,
})
export class RootCauseWidget implements ToolRenderer<RootCauseWidgetArgs> {
  readonly toolCall = input.required<AngularToolCall<RootCauseWidgetArgs>>();

  protected readonly cause = computed(() => this.toolCall().args.cause ?? '');
  protected readonly summary = computed(
    () => this.toolCall().args.summary ?? '',
  );
  protected readonly timeline = computed<Partial<TimelineEntry>[]>(
    () => this.toolCall().args.timeline ?? [],
  );
}

export const rootCauseWidget = createFrontendTool({
  name: 'rootCauseWidget',
  description: `
    Card with the root cause of a delayed order and its shipment timeline.
    Fill it from the diagnoseDelay result: cause = rootCause.label,
    summary = rootCause.summary, timeline = timeline.
  `,
  parameters: rootCauseWidgetSchema,
  component: RootCauseWidget,
  followUp: false,
  handler: async () => ({ shown: true }),
});
