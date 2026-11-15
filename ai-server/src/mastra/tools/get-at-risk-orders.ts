import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

import { DEMO_TODAY } from '../data/orders-data.js';
import { listOrders } from '../data/orders-store.js';

const orderStatusSchema = z.enum([
  'late',
  'risk',
  'watch',
  'mitigated',
  'expedited',
  'rescheduled',
]);

const orderSummarySchema = z.object({
  id: z.string(),
  customer: z.string(),
  keyAccount: z.boolean(),
  lane: z.string(),
  carrier: z.string(),
  promised: z.string(),
  eta: z.string(),
  delayDays: z.number(),
  value: z.number(),
  status: orderStatusSchema,
  reason: z.string(),
});

export const getAtRiskOrdersTool = createTool({
  id: 'getAtRiskOrders',
  description:
    'Returns the open sales orders that will or may miss their promised delivery date, sorted by order value. Optional filters narrow the list to key accounts or to given statuses.',
  inputSchema: z.object({
    keyAccountsOnly: z
      .boolean()
      .optional()
      .describe('Only return orders of key accounts'),
    statuses: z
      .array(orderStatusSchema)
      .optional()
      .describe('Only return orders with one of these statuses'),
  }),
  outputSchema: z.object({
    today: z.string(),
    orders: z.array(orderSummarySchema),
  }),
  execute: async ({ keyAccountsOnly, statuses }) => {
    const orders = listOrders()
      .filter((order) => !keyAccountsOnly || order.keyAccount)
      .filter(
        (order) =>
          !statuses || statuses.length === 0 || statuses.includes(order.status),
      )
      .sort((a, b) => b.value - a.value)
      .map((order) => ({
        id: order.id,
        customer: order.customer,
        keyAccount: order.keyAccount,
        lane: `${order.from} → ${order.to}`,
        carrier: `${order.carrier} · ${order.mode}`,
        promised: order.promised,
        eta: order.eta,
        delayDays: order.delayDays,
        value: order.value,
        status: order.status,
        reason: order.note,
      }));
    return { today: DEMO_TODAY, orders };
  },
});
