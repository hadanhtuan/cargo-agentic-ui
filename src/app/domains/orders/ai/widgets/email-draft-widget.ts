import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { type AngularToolCall, type ToolRenderer } from '@copilotkit/angular';
import { z } from 'zod';

import { Icon } from '../../../shared/ui-common/icon';
import { formatClock } from '../../../shared/util-common/format';
import { createFrontendTool } from '../../../shared/util-copilotkit/tool-definition';
import { OrderClient, type SentEmail } from '../../data/order-client';

const emailDraftWidgetSchema = z.object({
  orderId: z.string(),
  to: z.string().describe('"<contact name> · <contact role>, <customer>"'),
  subject: z.string(),
  body: z.string().describe('Plain-text email body with line breaks'),
});

export type EmailDraftWidgetArgs = z.infer<typeof emailDraftWidgetSchema>;

@Component({
  selector: 'app-email-draft-widget',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    @let args = toolCall().args;
    @let sentEmail = sent();
    <div class="email">
      <div class="email-head">
        <app-icon name="mail" [size]="15" />
        <span class="email-title">Email to customer</span>
        <span class="widget-name mono">emailDraftWidget</span>
      </div>
      <dl class="meta">
        <dt>To</dt>
        <dd>{{ args.to }}</dd>
        <dt>Subject</dt>
        <dd>{{ args.subject }}</dd>
      </dl>
      @if (sentEmail) {
        <div class="body-text">{{ sentEmail.body }}</div>
      } @else {
        <label [for]="bodyId()" class="sr-only">Email text</label>
        <textarea
          [id]="bodyId()"
          rows="9"
          [name]="bodyId()"
          [disabled]="!ready() || sending()"
          [(ngModel)]="body"></textarea>
        <div class="email-actions">
          <button
            type="button"
            class="btn btn-primary"
            [disabled]="!ready() || sending() || !body().trim()"
            (click)="send()">
            <app-icon name="send" [size]="14" [strokeWidth]="2" />
            {{ sending() ? 'Sending…' : 'Send email' }}
          </button>
          <span class="hint">Nothing goes out until you send.</span>
        </div>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      }
    </div>
    @if (sentEmail) {
      <div class="sent fade-in">
        <app-icon name="checkCircle" [size]="18" [strokeWidth]="2" />
        <div class="sent-text">
          <span class="sent-title">Email sent to {{ recipient() }}</span>
          <span class="sent-sub"
            >{{ sentAt() }} · copy filed on {{ sentEmail.orderId }}</span
          >
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .email {
      border: 1px solid var(--border);
      background: var(--surface-2);
      border-radius: 12px;
      overflow: hidden;
    }

    .email-head {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      font-size: 12.5px;
      color: var(--text-2);
    }

    .email-title {
      font-weight: 600;
      color: var(--text);
    }

    .widget-name {
      margin-left: auto;
      font-size: 11px;
      color: var(--text-3);
    }

    .meta {
      margin: 0;
      padding: 10px 14px;
      display: grid;
      grid-template-columns: 56px 1fr;
      gap: 4px 8px;
      font-size: 12.5px;
      border-bottom: 1px solid var(--border);
    }

    .meta dt {
      color: var(--text-3);
    }

    .meta dd {
      margin: 0;
    }

    textarea {
      display: block;
      width: 100%;
      border: 0;
      outline: none;
      resize: vertical;
      padding: 10px 14px;
      background: transparent;
      color: var(--text);
      font-size: 13px;
      line-height: 1.5;
    }

    .body-text {
      padding: 10px 14px;
      font-size: 13px;
      line-height: 1.5;
      color: var(--text-2);
      white-space: pre-line;
    }

    .email-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-top: 1px solid var(--border);
    }

    .hint {
      font-size: 12px;
      color: var(--text-3);
    }

    .error {
      padding: 0 14px 10px;
      font-size: 12.5px;
      color: var(--late);
    }

    .sent {
      display: flex;
      align-items: center;
      gap: 10px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      border-radius: 12px;
      padding: 12px 14px;
      color: var(--ok);
    }

    .sent-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .sent-title {
      font-weight: 600;
      font-size: 13.5px;
      color: var(--text);
    }

    .sent-sub {
      font-size: 12.5px;
      color: var(--text-2);
    }
  `,
})
export class EmailDraftWidget implements ToolRenderer<EmailDraftWidgetArgs> {
  private readonly client = inject(OrderClient);

  readonly toolCall = input.required<AngularToolCall<EmailDraftWidgetArgs>>();

  protected readonly body = linkedSignal(() => this.toolCall().args.body ?? '');
  protected readonly sending = signal(false);
  protected readonly sent = signal<SentEmail | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly ready = computed(
    () => this.toolCall().status === 'complete',
  );

  protected readonly bodyId = computed(
    () => `email-body-${this.toolCall().args.orderId ?? 'draft'}`,
  );

  protected readonly recipient = computed(() =>
    (this.toolCall().args.to ?? '').split('·')[0].trim(),
  );

  protected readonly sentAt = computed(() => {
    const sent = this.sent();
    return sent ? formatClock(sent.sentAt) : '';
  });

  protected async send(): Promise<void> {
    const args = this.toolCall().args;
    if (!args.orderId || !args.to || !args.subject) {
      return;
    }
    this.sending.set(true);
    this.error.set(null);
    try {
      this.sent.set(
        await this.client.sendEmail(args.orderId, {
          to: args.to,
          subject: args.subject,
          body: this.body(),
        }),
      );
    } catch {
      this.error.set('The email could not be sent. Try again.');
    } finally {
      this.sending.set(false);
    }
  }
}

export const emailDraftWidget = createFrontendTool({
  name: 'emailDraftWidget',
  description: `
    Editable email draft to the customer. The user reviews it, changes it if
    needed and sends it with the "Send email" button. You never send it.
  `,
  parameters: emailDraftWidgetSchema,
  component: EmailDraftWidget,
  followUp: false,
  handler: async () => ({ shown: true }),
});
