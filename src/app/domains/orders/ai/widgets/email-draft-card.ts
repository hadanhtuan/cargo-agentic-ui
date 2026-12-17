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

const emailDraftSchema = z.object({
  orderId: z
    .string()
    .describe('Sales order id the email is about, e.g. SO-10482'),
  to: z.string().describe('Email address of the customer contact'),
  subject: z.string(),
  body: z.string().describe('Plain-text email body with line breaks'),
});

export type EmailDraftArgs = z.infer<typeof emailDraftSchema>;

@Component({
  selector: 'app-email-draft-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    @let args = toolCall().args;
    @let sentEmail = sent();
    <span class="tool-chip" [class.complete]="ready()"
      >emailDraft · {{ stateLabel() }}</span
    >
    <div class="email">
      <span class="email-title">Email draft</span>
      <dl class="meta">
        <dt>To</dt>
        <dd>
          @if (args.to) {
            {{ args.to }}
          } @else {
            <span class="skeleton medium"></span>
          }
        </dd>
        <dt>Subject</dt>
        <dd>
          @if (editing()) {
            <label [for]="subjectId()" class="sr-only">Subject</label>
            <input
              type="text"
              [id]="subjectId()"
              [name]="subjectId()"
              [(ngModel)]="subject" />
          } @else if (subject()) {
            {{ subject() }}
          } @else {
            <span class="skeleton"></span>
          }
        </dd>
      </dl>
      @if (editing()) {
        <label [for]="bodyId()" class="sr-only">Email text</label>
        <textarea
          rows="8"
          [id]="bodyId()"
          [name]="bodyId()"
          [(ngModel)]="body"></textarea>
      } @else if (body()) {
        <div class="body-text">{{ body() }}</div>
      } @else {
        <div class="body-skeleton" aria-hidden="true">
          <span class="skeleton"></span>
          <span class="skeleton"></span>
          <span class="skeleton medium"></span>
        </div>
      }
      @if (sentEmail) {
        <div class="sent fade-in">
          <app-icon name="checkCircle" [size]="16" [strokeWidth]="2" />
          Sent to {{ sentEmail.to }} at {{ sentAt() }}
        </div>
      } @else {
        <div class="email-actions">
          <button
            type="button"
            class="btn btn-sm"
            [disabled]="!ready() || sending()"
            (click)="toggleEdit()">
            {{ editing() ? 'Done' : 'Edit' }}
          </button>
          <button
            type="button"
            class="btn btn-sm btn-primary"
            [disabled]="!canSend()"
            (click)="send()">
            {{ sending() ? 'Sending…' : 'Send' }}
          </button>
        </div>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .email {
      border: 1px solid var(--line);
      background: var(--surface);
      border-radius: 14px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .email-title {
      font-weight: 700;
    }

    .meta {
      margin: 0;
      display: grid;
      grid-template-columns: 56px 1fr;
      align-items: center;
      gap: 6px 8px;
      font-size: 13px;
    }

    .meta dt {
      font-size: 12px;
      color: var(--text-3);
    }

    .meta dd {
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    input,
    textarea {
      display: block;
      width: 100%;
      font: inherit;
      border: 1.5px solid var(--border);
      border-radius: 8px;
      outline: none;
    }

    input {
      padding: 3px 8px;
    }

    textarea {
      resize: vertical;
      padding: 8px 10px;
      font-size: 13.5px;
      line-height: 1.5;
    }

    input:focus,
    textarea:focus {
      border-color: var(--ink);
    }

    .body-text {
      font-size: 13.5px;
      line-height: 1.55;
      white-space: pre-line;
    }

    .body-skeleton {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 4px 0;
    }

    .skeleton {
      display: block;
      height: 10px;
      border-radius: 5px;
      background: var(--surface-3);
      animation: pulse 1.2s ease-in-out infinite;
    }

    .skeleton.medium {
      width: 60%;
    }

    .email-actions {
      display: flex;
      gap: 10px;
      padding-top: 4px;
    }

    .email-actions .btn {
      min-width: 84px;
    }

    .error {
      font-size: 12.5px;
      color: var(--late);
    }

    .sent {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 10px;
      background: var(--green);
      font-size: 13px;
      font-weight: 500;
    }
  `,
})
export class EmailDraftCard implements ToolRenderer<EmailDraftArgs> {
  private readonly client = inject(OrderClient);

  readonly toolCall = input.required<AngularToolCall<EmailDraftArgs>>();

  protected readonly subject = linkedSignal(
    () => this.toolCall().args.subject ?? '',
  );
  protected readonly body = linkedSignal(() => this.toolCall().args.body ?? '');
  protected readonly editing = signal(false);
  protected readonly sending = signal(false);
  protected readonly sent = signal<SentEmail | null>(null);
  protected readonly error = signal<string | null>(null);

  protected readonly ready = computed(
    () => this.toolCall().status === 'complete',
  );

  protected readonly stateLabel = computed(() =>
    this.ready() ? 'complete' : 'in progress',
  );

  protected readonly canSend = computed(
    () =>
      this.ready() &&
      !this.sending() &&
      !!this.subject().trim() &&
      !!this.body().trim(),
  );

  private readonly idSuffix = computed(
    () => this.toolCall().args.orderId ?? 'draft',
  );

  protected readonly subjectId = computed(
    () => `email-subject-${this.idSuffix()}`,
  );

  protected readonly bodyId = computed(() => `email-body-${this.idSuffix()}`);

  protected readonly sentAt = computed(() => {
    const sent = this.sent();
    return sent ? formatClock(sent.sentAt) : '';
  });

  protected toggleEdit(): void {
    this.editing.update((editing) => !editing);
  }

  protected async send(): Promise<void> {
    const args = this.toolCall().args;
    if (!args.orderId || !args.to || !this.canSend()) {
      return;
    }
    this.sending.set(true);
    this.editing.set(false);
    this.error.set(null);
    try {
      this.sent.set(
        await this.client.sendEmail(args.orderId, {
          to: args.to,
          subject: this.subject(),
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

export const emailDraftTool = createFrontendTool({
  name: 'emailDraft',
  description: `
    Draft an email to the customer. Shows your EmailDraftCard: the user reviews
    it, edits it if needed and sends it with the "Send" button. You never send
    it.
  `,
  parameters: emailDraftSchema,
  component: EmailDraftCard,
  followUp: false,
  handler: async () => ({ shown: true, sent: false }),
});
