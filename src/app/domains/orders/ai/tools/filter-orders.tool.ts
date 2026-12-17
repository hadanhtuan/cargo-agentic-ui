import { inject } from '@angular/core';
import { z } from 'zod';

import { createFrontendTool } from '../../../shared/util-copilotkit/tool-definition';
import { OrderStore } from '../../data/order-store';

const filterOrdersSchema = z.object({
  keyAccountsOnly: z
    .boolean()
    .optional()
    .describe('true: show only orders of key accounts'),
  lateOnly: z
    .boolean()
    .optional()
    .describe('true: show only orders that will miss their promised date'),
});

export type FilterOrdersArgs = z.infer<typeof filterOrdersSchema>;

const clearOrderFilterSchema = z.object({});

export type ClearOrderFilterArgs = z.infer<typeof clearOrderFilterSchema>;

export const filterOrdersTool = createFrontendTool({
  name: 'filterOrders',
  description: `
    Filter the order table on the exception desk. The user sees a chip with the
    filter and can remove it.
  `,
  parameters: filterOrdersSchema,
  handler: async ({ keyAccountsOnly, lateOnly }) => {
    const store = inject(OrderStore);
    const visibleOrderIds = store.applyFilter({
      keyAccountsOnly: keyAccountsOnly ?? false,
      lateOnly: lateOnly ?? false,
    });
    return {
      ok: true,
      filter: store.filter()?.label ?? 'none',
      visibleOrderIds,
    };
  },
});

export const clearOrderFilterTool = createFrontendTool({
  name: 'clearOrderFilter',
  description:
    'Removes the table filter so all open exceptions are visible again.',
  parameters: clearOrderFilterSchema,
  handler: async () => {
    inject(OrderStore).clearFilter();
    return { ok: true };
  },
});
