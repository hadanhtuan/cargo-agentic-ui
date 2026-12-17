import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { type AngularToolCall, type ToolRenderer } from '@copilotkit/angular';
import { z } from 'zod';

import { ChatRegistry } from '../../../shared/ui-assistant/chat-registry';
import { Icon } from '../../../shared/ui-common/icon';
import { createRenderToolCall } from '../../../shared/util-copilotkit/tool-definition';

const diagnoseDelayArgsSchema = z.object({
  orderId: z.string(),
});

export type DiagnoseDelayArgs = z.infer<typeof diagnoseDelayArgsSchema>;

interface DiagnosisStepDefinition {
  tool: string;
  label: string;
}

interface DiagnosisStepView extends DiagnosisStepDefinition {
  state: 'done' | 'running' | 'pending';
  summary: string | null;
}

interface DiagnosisResult {
  ok: boolean;
  result?: string;
  steps?: { tool: string; summary: string }[];
}

const DIAGNOSIS_STEPS: readonly DiagnosisStepDefinition[] = [
  { tool: 'trackShipment', label: 'Track the shipment' },
  { tool: 'getCarrierEvents', label: 'Read carrier events' },
  { tool: 'checkStock', label: 'Check stock in other warehouses' },
  { tool: 'estimateImpact', label: 'Estimate customer impact' },
];

export const DIAGNOSIS_STEP_TOOLS: ReadonlySet<string> = new Set(
  DIAGNOSIS_STEPS.map((step) => step.tool),
);

function parseJson(value: string | undefined): unknown {
  if (!value) {
    return undefined;
  }
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function readSummary(content: string): string | null {
  const parsed = parseJson(content) as { summary?: unknown } | undefined;
  return typeof parsed?.summary === 'string' ? parsed.summary : null;
}

@Component({
  selector: 'app-diagnosis-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="card">
      <div class="head">
        <span class="title">{{ title() }}</span>
        <span class="tool-chip" [class.complete]="complete()"
          >diagnoseDelay · {{ complete() ? 'complete' : 'running' }}</span
        >
      </div>
      @if (error()) {
        <p class="error">{{ error() }}</p>
      } @else {
        <ol class="steps">
          @for (step of steps(); track step.tool) {
            <li class="step step-{{ step.state }}">
              <span class="state">
                @switch (step.state) {
                  @case ('done') {
                    <app-icon name="checkCircle" [strokeWidth]="2" />
                  }
                  @case ('running') {
                    <app-icon class="spin" name="spinner" [strokeWidth]="2" />
                  }
                  @default {
                    <app-icon name="pending" />
                  }
                }
              </span>
              <div class="step-text">
                <div class="step-line">
                  <span class="step-label">{{ step.label }}</span>
                  <span class="step-tool mono">{{ step.tool }}</span>
                </div>
                @if (step.summary) {
                  <div class="step-summary fade-in">{{ step.summary }}</div>
                }
              </div>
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

    .card {
      gap: 4px;
      padding: 12px 14px;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-bottom: 6px;
    }

    .title {
      font-weight: 600;
      font-size: 13px;
    }

    .tool-chip {
      margin-left: auto;
    }

    .step-tool {
      margin-left: auto;
      font-size: 11px;
      color: var(--text-3);
      white-space: nowrap;
    }

    .steps {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .step {
      display: grid;
      grid-template-columns: 18px 1fr;
      gap: 10px;
      padding: 5px 0;
    }

    .state {
      display: inline-flex;
      width: 18px;
      height: 18px;
      align-items: center;
      justify-content: center;
      margin-top: 1px;
    }

    .step-done .state {
      color: var(--ok);
    }

    .step-running .state {
      color: var(--ai-text);
    }

    .step-pending .state,
    .step-pending .step-label {
      color: var(--text-3);
    }

    .step-text {
      min-width: 0;
    }

    .step-line {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }

    .step-label {
      font-size: 13px;
    }

    .step-summary {
      font-size: 12.5px;
      color: var(--text-3);
    }

    .error {
      font-size: 12.5px;
      color: var(--late);
    }
  `,
})
export class DiagnosisCard implements ToolRenderer<DiagnoseDelayArgs> {
  private readonly chatRegistry = inject(ChatRegistry);

  readonly toolCall = input.required<AngularToolCall<DiagnoseDelayArgs>>();

  private readonly orderId = computed(
    () => this.toolCall().args.orderId?.trim().toUpperCase() ?? '',
  );

  protected readonly complete = computed(
    () => this.toolCall().status === 'complete',
  );

  private readonly result = computed(
    () => parseJson(this.toolCall().result) as DiagnosisResult | undefined,
  );

  protected readonly error = computed(() => {
    const result = this.result();
    return result && !result.ok ? (result.result ?? 'Diagnosis failed.') : null;
  });

  private readonly streamedSummaries = computed(() => {
    const orderId = this.orderId();
    const messages = this.chatRegistry.chat()?.store().messages() ?? [];
    const toolByCallId = new Map<string, string>();
    const summaries = new Map<string, string>();

    for (const message of messages) {
      if (message.role === 'assistant') {
        for (const toolCall of message.toolCalls ?? []) {
          const args = parseJson(toolCall.function.arguments) as
            { orderId?: unknown } | undefined;
          if (
            DIAGNOSIS_STEP_TOOLS.has(toolCall.function.name) &&
            args?.orderId === orderId
          ) {
            toolByCallId.set(toolCall.id, toolCall.function.name);
          }
        }
      }
      if (message.role === 'tool') {
        const tool = toolByCallId.get(message.toolCallId);
        const summary = readSummary(message.content);
        if (tool && summary) {
          summaries.set(tool, summary);
        }
      }
    }

    return summaries;
  });

  protected readonly steps = computed<DiagnosisStepView[]>(() => {
    const complete = this.complete();
    const streamed = this.streamedSummaries();
    const final = new Map(
      (this.result()?.steps ?? []).map((step) => [step.tool, step.summary]),
    );
    let runningAssigned = false;

    return DIAGNOSIS_STEPS.map((step) => {
      const summary = final.get(step.tool) ?? streamed.get(step.tool) ?? null;
      const done = complete || summary !== null;
      const running = !done && !runningAssigned;
      if (running) {
        runningAssigned = true;
      }
      return {
        ...step,
        summary,
        state: done ? 'done' : running ? 'running' : 'pending',
      };
    });
  });

  protected readonly title = computed(() => {
    const orderId = this.orderId();
    if (this.error()) {
      return `Could not diagnose ${orderId}`;
    }
    return this.complete()
      ? `Diagnosis of ${orderId} complete`
      : `Diagnosing ${orderId}`;
  });
}

export const diagnosisCard = createRenderToolCall({
  name: 'diagnoseDelay',
  args: diagnoseDelayArgsSchema,
  component: DiagnosisCard,
});
