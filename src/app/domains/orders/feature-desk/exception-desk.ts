import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { Icon } from '../../shared/ui-common/icon';
import { StatusChip } from '../../shared/ui-common/status-chip';
import {
  EuroPipe,
  formatEuroK,
  ShortDatePipe,
} from '../../shared/util-common/format';
import {
  type Order,
  STATUS_PRESENTATION,
  type StatusTone,
} from '../data/order';
import { OrderStore } from '../data/order-store';

interface RowView {
  order: Order;
  tone: StatusTone;
  label: string;
  delayText: string;
  delayTone: string;
  touched: boolean;
  focused: boolean;
  actionLabel: string;
  actionDisabled: boolean;
}

@Component({
  selector: 'app-exception-desk',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, StatusChip, EuroPipe, ShortDatePipe],
  templateUrl: './exception-desk.html',
  styleUrl: './exception-desk.css',
})
export class ExceptionDesk {
  protected readonly store = inject(OrderStore);

  readonly copilotBusy = input(false);
  readonly investigate = output<string>();

  protected readonly kpis = this.store.kpis;
  protected readonly bars = this.store.carrierBars;

  protected readonly revenueText = computed(() =>
    formatEuroK(this.kpis().revenue),
  );

  protected readonly atRiskDelta = computed(() => {
    const baseline = this.store.baseline();
    return baseline ? baseline.atRisk - this.kpis().atRisk : 0;
  });

  protected readonly revenueDelta = computed(() => {
    const baseline = this.store.baseline();
    const delta = baseline ? baseline.revenue - this.kpis().revenue : 0;
    return delta > 0 ? `−${formatEuroK(delta)}` : null;
  });

  protected readonly rows = computed<RowView[]>(() => {
    const touched = new Set(this.store.touchedIds());
    const focusedId = this.store.focusedId();
    const busy = this.copilotBusy();
    return this.store.visibleOrders().map((order) => {
      const presentation = STATUS_PRESENTATION[order.status];
      const focused = order.id === focusedId;
      const handled = order.recovery !== null;
      return {
        order,
        tone: presentation.tone,
        label: presentation.label,
        delayText: order.delayDays > 0 ? `+${order.delayDays} d` : 'on time',
        delayTone:
          order.delayDays === 0
            ? 'muted'
            : order.status === 'late'
              ? 'late'
              : 'risk',
        touched: touched.has(order.id),
        focused,
        actionLabel: handled
          ? 'Handled'
          : focused && busy
            ? 'Working…'
            : focused
              ? 'In Copilot'
              : 'Investigate',
        actionDisabled: handled || busy,
      };
    });
  });

  protected investigateOrder(orderId: string): void {
    this.investigate.emit(orderId);
  }
}
