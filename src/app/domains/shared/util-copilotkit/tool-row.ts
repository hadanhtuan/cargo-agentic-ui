import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import {
  type AngularToolCall,
  CopilotKit,
  type ToolRenderer,
} from '@copilotkit/angular';
import { z } from 'zod';

import { createRenderToolCall } from './tool-definition';
import { ToolLabels } from './tool-labels';

const toolRowArgsSchema = z.record(z.string(), z.unknown());

export type ToolRowArgs = z.infer<typeof toolRowArgsSchema>;

@Component({
  selector: 'app-tool-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tool-row fade-in">
      @if (done()) {
        <svg
          class="state ok"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true">
          <path d="M20 6 9 17l-5-5" />
        </svg>
      } @else {
        <svg
          class="state spin running"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-6.2-8.6" />
        </svg>
      }
      <span>{{ label() }}</span>
      <span class="tool-name">{{ name() }} · {{ side() }}</span>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }

    .state {
      flex: 0 0 auto;
    }

    .ok {
      color: var(--ok);
    }

    .running {
      color: var(--ai-text);
    }
  `,
})
export class ToolRow implements ToolRenderer<ToolRowArgs> {
  private readonly copilotKit = inject(CopilotKit);
  private readonly toolLabels = inject(ToolLabels);

  readonly toolCall = input.required<AngularToolCall<ToolRowArgs>>();

  protected readonly name = computed(() => this.toolCall().name ?? 'tool');

  protected readonly done = computed(
    () => this.toolCall().status === 'complete',
  );

  protected readonly side = computed(() =>
    this.copilotKit
      .clientToolCallRenderConfigs()
      .some((tool) => tool.name === this.name())
      ? 'browser'
      : 'server',
  );

  protected readonly label = computed(() =>
    this.toolLabels.describe(
      this.name(),
      this.toolCall().args ?? {},
      this.done(),
    ),
  );
}

export const toolRow = createRenderToolCall({
  name: '*',
  args: toolRowArgsSchema,
  component: ToolRow,
});
