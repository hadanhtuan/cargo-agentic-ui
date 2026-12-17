import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import { Icon } from '../../shared/ui-common/icon';
import { EuroPipe } from '../../shared/util-common/format';
import {
  type AgentActivity,
  type Booking,
  type Order,
  type StatusTone,
} from '../data/order';
import { OrderStore } from '../data/order-store';

type StepState = 'idle' | 'working' | 'done' | 'waiting';

interface StepView {
  title: string;
  text: string;
  state: StepState;
}

interface NavItem {
  label: string;
  active: boolean;
  agent: boolean;
}

const NAV_STEPS: Record<string, string | null> = {
  Orders: 'Orders',
  Tracking: 'Tracking',
  Carriers: null,
  Stock: 'Stock',
  Bookings: 'Booking',
};

type RowTone = 'none' | 'focused' | 'updated';

interface RowStatus {
  status: string;
  statusTone: StatusTone;
}

interface RowView extends RowStatus {
  order: Order;
  tone: RowTone;
}

function daysLate(days: number): string {
  return days === 1 ? '1 day late' : `${days} days late`;
}

function rowStatus(order: Order, booking: Booking | undefined): RowStatus {
  if (order.recovery) {
    return {
      status: `On time · ${order.recovery.title.toLowerCase()}`,
      statusTone: 'ok',
    };
  }
  if (booking?.status === 'draft') {
    return { status: `${booking.title} · draft`, statusTone: 'risk' };
  }
  return order.delayDays > 0
    ? { status: daysLate(order.delayDays), statusTone: 'late' }
    : { status: 'On time', statusTone: 'watch' };
}

function agentStep(title: string, text: string | null, idle: string): StepView {
  if (!text) {
    return { title, text: idle, state: 'idle' };
  }
  return { title, text, state: text.endsWith('…') ? 'working' : 'done' };
}

function bookingStep(booking: Booking | undefined): StepView {
  if (booking?.status === 'draft') {
    return {
      title: 'Booking',
      text: `${booking.title} · draft, waits for your approval`,
      state: 'waiting',
    };
  }
  if (booking?.status === 'booked') {
    return {
      title: 'Booking',
      text: `${booking.title} · booked ${booking.reference ?? ''}`.trim(),
      state: 'done',
    };
  }
  return { title: 'Booking', text: 'Prepare a recovery', state: 'idle' };
}

@Component({
  selector: 'app-exception-desk',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, EuroPipe],
  templateUrl: './exception-desk.html',
  styleUrl: './exception-desk.css',
})
export class ExceptionDesk {
  protected readonly store = inject(OrderStore);

  readonly activity = input<AgentActivity>({
    status: 'idle',
    line: null,
    findings: null,
  });
  readonly bookings = input<Readonly<Record<string, Booking>>>({});

  protected readonly steps = computed<StepView[]>(() => {
    const focusedId = this.store.focusedId();
    const filter = this.store.filter();
    const findings = this.activity().findings;
    const current =
      findings && findings.orderId === focusedId ? findings : null;

    const ordersText = focusedId
      ? `${focusedId} opened`
      : filter
        ? `${this.store.visibleOrders().length} orders · ${filter.label}`
        : null;

    return [
      agentStep('Orders', ordersText, 'Find the late order'),
      agentStep(
        'Tracking',
        current?.tracking ?? null,
        'Read the carrier events',
      ),
      agentStep('Stock', current?.stock ?? null, 'Check other warehouses'),
      bookingStep(focusedId ? this.bookings()[focusedId] : undefined),
    ];
  });

  protected readonly navItems = computed<NavItem[]>(() => {
    const reached = new Set(
      this.steps()
        .filter((step) => step.state !== 'idle')
        .map((step) => step.title),
    );
    return Object.entries(NAV_STEPS).map(([label, step]) => ({
      label,
      active: label === 'Orders',
      agent: step !== null && reached.has(step),
    }));
  });

  protected readonly rows = computed<RowView[]>(() => {
    const touched = new Set(this.store.touchedIds());
    const focusedId = this.store.focusedId();
    const bookings = this.bookings();
    return this.store.visibleOrders().map((order) => ({
      order,
      ...rowStatus(order, bookings[order.id]),
      tone: touched.has(order.id)
        ? 'updated'
        : order.id === focusedId
          ? 'focused'
          : 'none',
    }));
  });
}
