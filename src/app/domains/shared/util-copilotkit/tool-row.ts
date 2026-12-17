import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { type AngularToolCall, type ToolRenderer } from '@copilotkit/angular';
import { z } from 'zod';

import { createRenderToolCall } from './tool-definition';
import { ToolLabels } from './tool-labels';

const toolRowArgsSchema = z.record(z.string(), z.unknown());

export type ToolRowArgs = z.infer<typeof toolRowArgsSchema>;

@Component({
  selector: 'app-tool-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="tool-chip" [class.complete]="done()" [title]="label()"
      >{{ name() }} · {{ done() ? 'complete' : 'running' }}</span
    >
  `,
  styles: `
    :host {
      display: flex;
    }
  `,
})
export class ToolRow implements ToolRenderer<ToolRowArgs> {
  private readonly toolLabels = inject(ToolLabels);

  readonly toolCall = input.required<AngularToolCall<ToolRowArgs>>();

  protected readonly name = computed(() => this.toolCall().name ?? 'tool');

  protected readonly done = computed(
    () => this.toolCall().status === 'complete',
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
