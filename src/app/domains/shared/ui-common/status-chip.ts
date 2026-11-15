import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type StatusTone = 'late' | 'risk' | 'ok' | 'watch';

@Component({
  selector: 'app-status-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="chip tone-{{ tone() }}">{{ label() }}</span>`,
  styles: `
    :host {
      display: inline-flex;
    }
  `,
})
export class StatusChip {
  readonly tone = input.required<StatusTone>();
  readonly label = input.required<string>();
}
