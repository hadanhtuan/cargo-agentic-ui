import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { type AngularToolCall, type ToolRenderer } from '@copilotkit/angular';
import { MarkdownComponent } from 'ngx-markdown';
import { z } from 'zod';

import { createFrontendTool } from '../../util-copilotkit/tool-definition';
import { CopilotLabel } from '../copilot-label';

const messageWidgetSchema = z.object({
  text: z.string().describe('Markdown-formatted text to show to the user'),
});

export type MessageWidgetArgs = z.infer<typeof messageWidgetSchema>;

@Component({
  selector: 'app-message-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MarkdownComponent, CopilotLabel],
  template: `
    <app-copilot-label />
    <markdown class="md" [data]="text()" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
  `,
})
export class MessageWidget implements ToolRenderer<MessageWidgetArgs> {
  readonly toolCall = input.required<AngularToolCall<MessageWidgetArgs>>();

  protected readonly text = computed(() => this.toolCall().args.text ?? '');
}

export const messageWidget = createFrontendTool({
  name: 'messageWidget',
  description: `
    Shows a short Markdown message to the user in the Copilot panel.
    This is the only way to talk to the user. It can be combined with other
    widget tools in the same turn; call it first.
  `,
  parameters: messageWidgetSchema,
  component: MessageWidget,
  followUp: false,
  handler: async () => ({ shown: true }),
});
