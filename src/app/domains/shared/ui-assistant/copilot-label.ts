import { ChangeDetectionStrategy, Component } from '@angular/core';

import { Icon } from '../ui-common/icon';

@Component({
  selector: 'app-copilot-label',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <span class="mark"
      ><app-icon name="sparkle" [size]="12" [strokeWidth]="2"
    /></span>
    <span class="name">Copilot</span>
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12.5px;
    }

    .mark {
      width: 20px;
      height: 20px;
      border-radius: 6px;
      background: var(--ai-bg);
      color: var(--ai-text);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }

    .name {
      font-weight: 600;
      color: var(--text-2);
    }
  `,
})
export class CopilotLabel {}
