import { computed, inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
} from '@ngrx/signals';

import {
  filterLabel,
  isAtRisk,
  matchesCriteria,
  type Order,
  type OrderCriteria,
  type OrderFilter,
} from './order';
import { OrderClient } from './order-client';

interface OrderState {
  orders: Order[];
  loading: boolean;
  error: string | null;
  filter: OrderFilter | null;
  query: string;
  focusedId: string | null;
  touchedIds: readonly string[];
}

const initialState: OrderState = {
  orders: [],
  loading: false,
  error: null,
  filter: null,
  query: '',
  focusedId: null,
  touchedIds: [],
};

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
        patchState(store, { orders, loading: false });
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
    applyFilter(criteria: OrderCriteria): string[] {
      if (!criteria.keyAccountsOnly && !criteria.lateOnly) {
        patchState(store, { filter: null });
        return store.orders().map((order) => order.id);
      }
      const orderIds = store
        .orders()
        .filter((order) => matchesCriteria(order, criteria))
        .map((order) => order.id);
      patchState(store, {
        filter: { ...criteria, label: filterLabel(criteria), orderIds },
      });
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
