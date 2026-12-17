import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

interface IconDefinition {
  paths: readonly string[];
  strokeWidth?: number;
  dash?: string;
  fill?: boolean;
}

const ICONS = {
  cube: { paths: ['M21 8 12 3 3 8v8l9 5 9-5z', 'm3 8 9 5 9-5', 'M12 13v8'] },
  sparkle: {
    paths: ['M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z'],
  },
  copilot: {
    paths: [
      'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z',
      'M19 3v4M17 5h4',
    ],
  },
  search: { paths: ['M4 11a7 7 0 1 0 14 0a7 7 0 1 0 -14 0', 'm20 20-3.5-3.5'] },
  sun: {
    paths: [
      'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
      'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
    ],
  },
  moon: { paths: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'] },
  close: { paths: ['M18 6 6 18M6 6l12 12'] },
  chevronDown: { paths: ['m6 9 6 6 6-6'] },
  check: { paths: ['M20 6 9 17l-5-5'] },
  checkCircle: {
    paths: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'm8 12 3 3 5-6'],
  },
  spinner: { paths: ['M21 12a9 9 0 1 1-6.2-8.6'] },
  pending: {
    paths: ['M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0'],
    strokeWidth: 1.6,
    dash: '3 3',
  },
  pause: {
    paths: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M10 9v6M14 9v6'],
  },
  pauseBars: { paths: ['M9 7v10', 'M15 7v10'] },
  undo: { paths: ['M9 14 4 9l5-5', 'M4 9h11a5 5 0 0 1 0 10h-3'] },
  mail: {
    paths: [
      'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
      'm3 7 9 6 9-6',
    ],
  },
  send: { paths: ['m22 2-7 20-4-9-9-4z', 'M22 2 11 13'] },
  arrowUp: { paths: ['M12 19V5', 'm5 12 7-7 7 7'] },
  newChat: {
    paths: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
  },
  edit: {
    paths: ['M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'],
  },
  panel: {
    paths: [
      'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
      'M15 4v16',
      'm8 10 2 2-2 2',
    ],
  },
  stop: {
    paths: [
      'M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z',
    ],
    fill: true,
  },
  alert: {
    paths: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M12 8v5', 'M12 16h.01'],
  },
} satisfies Record<string, IconDefinition>;

export type IconName = keyof typeof ICONS;

@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      [attr.fill]="definition().fill ? 'currentColor' : 'none'"
      stroke="currentColor"
      [attr.stroke-width]="definition().strokeWidth ?? strokeWidth()"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true">
      @for (path of definition().paths; track $index) {
        <path [attr.d]="path" [attr.stroke-dasharray]="definition().dash" />
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: 0 0 auto;
    }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(16);
  readonly strokeWidth = input(1.8);

  protected readonly definition = computed<IconDefinition>(
    () => ICONS[this.name()],
  );
}
