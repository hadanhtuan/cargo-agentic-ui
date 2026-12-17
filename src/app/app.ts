import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { ExceptionCopilot } from './domains/orders/ai/exception-copilot';
import { OrderStore } from './domains/orders/data/order-store';
import { ExceptionDesk } from './domains/orders/feature-desk/exception-desk';
import { ChatRegistry } from './domains/shared/ui-assistant/chat-registry';
import { CopilotPanel } from './domains/shared/ui-assistant/copilot-panel/copilot-panel';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ExceptionDesk, CopilotPanel],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly copilot = inject(ExceptionCopilot);
  protected readonly orders = inject(OrderStore);
  protected readonly collapsed = inject(ChatRegistry).collapsed;

  constructor() {
    this.copilot.init();
    void this.orders.load();
  }
}
