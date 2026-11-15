import { computed, inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
} from '@ngrx/signals';

import { isAtRisk, type Order, type OrderFilter } from './order';
import { OrderClient } from './order-client';

export interface CarrierBar {
  carrier: string;
  days: number;
  share: number;
}

export interface OrderKpis {
  atRisk: number;
  late: number;
  risk: number;
  keyAtRisk: number;
  revenue: number;
  averageDelay: number;
}

interface OrderState {
  orders: Order[];
  loading: boolean;
  error: string | null;
  filter: OrderFilter | null;
  query: string;
  focusedId: string | null;
  touchedIds: readonly string[];
  baseline: OrderKpis | null;
}

const initialState: OrderState = {
  orders: [],
  loading: false,
  error: null,
  filter: null,
  query: '',
  focusedId: null,
  touchedIds: [],
  baseline: null,
};

function computeKpis(orders: readonly Order[]): OrderKpis {
  const atRisk = orders.filter(isAtRisk);
  const late = atRisk.filter((order) => order.status === 'late').length;
  const delaySum = atRisk.reduce((sum, order) => sum + order.delayDays, 0);
  return {
    atRisk: atRisk.length,
    late,
    risk: atRisk.length - late,
    keyAtRisk: atRisk.filter((order) => order.keyAccount).length,
    revenue: atRisk.reduce((sum, order) => sum + order.value, 0),
    averageDelay: atRisk.length > 0 ? delaySum / atRisk.length : 0,
  };
}

function computeCarrierBars(orders: readonly Order[]): CarrierBar[] {
  const days = new Map<string, number>();
  for (const order of orders) {
    if (order.delayDays > 0) {
      days.set(order.carrier, (days.get(order.carrier) ?? 0) + order.delayDays);
    }
  }
  const sorted = [...days.entries()]
    .map(([carrier, total]) => ({ carrier, days: total }))
    .sort((a, b) => b.days - a.days)
    .slice(0, 4);
  const max = sorted[0]?.days ?? 1;
  return sorted.map((bar) => ({ ...bar, share: bar.days / max }));
}

function matchesQuery(order: Order, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return [order.id, order.customer, order.from, order.to, order.carrier]
    .join(' ')
    .toLowerCase()
    .includes(needle);
}

export const OrderStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed((store) => ({
    visibleOrders: computed(() => {
      const filter = store.filter();
      return store
        .orders()
        .filter((order) => !filter || filter.orderIds.includes(order.id))
        .filter((order) => matchesQuery(order, store.query()));
    }),
    kpis: computed(() => computeKpis(store.orders())),
    carrierBars: computed(() => computeCarrierBars(store.orders())),
    topExposure: computed(
      () =>
        store
          .orders()
          .filter(isAtRisk)
          .sort((a, b) => b.value * b.delayDays - a.value * a.delayDays)[0] ??
        null,
    ),
  })),
  withMethods((store, client = inject(OrderClient)) => ({
    async load(): Promise<void> {
      patchState(store, { loading: true, error: null });
      try {
        const orders = await client.loadOrders();
        patchState(store, {
          orders,
          loading: false,
          baseline: store.baseline() ?? computeKpis(orders),
        });
      } catch {
        patchState(store, {
          loading: false,
          error:
            'Could not load orders. Is the AI server running on port 3001?',
        });
      }
    },
    findOrder(orderId: string): Order | undefined {
      const normalized = orderId.trim().toUpperCase();
      return store.orders().find((order) => order.id === normalized);
    },
    applyFilter(filter: OrderFilter): string[] {
      const known = new Set(store.orders().map((order) => order.id));
      const orderIds = filter.orderIds
        .map((id) => id.trim().toUpperCase())
        .filter((id) => known.has(id));
      patchState(store, { filter: { label: filter.label, orderIds } });
      return orderIds;
    },
    clearFilter(): void {
      patchState(store, { filter: null });
    },
    setQuery(query: string): void {
      patchState(store, { query });
    },
    focus(orderId: string | null): void {
      patchState(store, {
        focusedId: orderId ? orderId.trim().toUpperCase() : null,
      });
    },
    upsert(order: Order, touchedByCopilot: boolean): void {
      const exists = store.orders().some((entry) => entry.id === order.id);
      const touchedIds = touchedByCopilot
        ? [...new Set([...store.touchedIds(), order.id])]
        : store.touchedIds().filter((id) => id !== order.id);
      patchState(store, {
        orders: exists
          ? store
              .orders()
              .map((entry) => (entry.id === order.id ? order : entry))
          : [...store.orders(), order],
        touchedIds,
      });
    },
  })),
);
