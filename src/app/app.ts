import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';

import { ExceptionCopilot } from './domains/orders/ai/exception-copilot';
import { OrderStore } from './domains/orders/data/order-store';
import { ExceptionDesk } from './domains/orders/feature-desk/exception-desk';
import { ChatRegistry } from './domains/shared/ui-assistant/chat-registry';
import { CopilotPanel } from './domains/shared/ui-assistant/copilot-panel/copilot-panel';
import { Icon } from './domains/shared/ui-common/icon';
import { ThemeService } from './domains/shared/util-common/theme-service';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExceptionDesk, CopilotPanel, Icon],
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: {
    '(document:keydown)': 'onKeydown($event)',
  },
})
export class App {
  protected readonly copilot = inject(ExceptionCopilot);
  protected readonly orders = inject(OrderStore);
  protected readonly theme = inject(ThemeService);
  protected readonly collapsed = inject(ChatRegistry).collapsed;

  private readonly search =
    viewChild.required<ElementRef<HTMLInputElement>>('search');

  constructor() {
    this.copilot.init();
    void this.orders.load();
  }

  protected onSearch(event: Event): void {
    this.orders.setQuery((event.target as HTMLInputElement).value);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.search().nativeElement.focus();
    }
  }
}
