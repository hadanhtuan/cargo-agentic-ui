import { inject } from '@angular/core';
import { z } from 'zod';

import { createFrontendTool } from '../../../shared/util-copilotkit/tool-definition';
import { OrderStore } from '../../data/order-store';

const filterOrdersSchema = z.object({
  orderIds: z
    .array(z.string())
    .describe(
      'Ids of the orders the table should show, e.g. from getAtRiskOrders',
    ),
  label: z
    .string()
    .describe(
      'Short label for the filter chip, e.g. "Key accounts · late or at risk"',
    ),
});

export type FilterOrdersArgs = z.infer<typeof filterOrdersSchema>;

const clearOrderFilterSchema = z.object({});

export type ClearOrderFilterArgs = z.infer<typeof clearOrderFilterSchema>;

export const filterOrdersTool = createFrontendTool({
  name: 'filterOrders',
  description: `
    Filters the order table on the exception desk so it shows only the given
    orders. The user sees a chip with your label and can remove it.
  `,
  parameters: filterOrdersSchema,
  handler: async ({ orderIds, label }) => {
    const store = inject(OrderStore);
    const visibleOrderIds = store.applyFilter({ label, orderIds });
    return { ok: true, visibleOrderIds };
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
