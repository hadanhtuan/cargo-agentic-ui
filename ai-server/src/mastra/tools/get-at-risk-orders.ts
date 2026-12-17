import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

import { DEMO_TODAY } from '../data/orders-data.js';
import { isoWeek, listOrders } from '../data/orders-store.js';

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
    'Orders that will miss their promised delivery date. Calls the Cargo API and returns the orders promised in the given ISO calendar week whose ETA is after the promised date, sorted by order value.',
  inputSchema: z.object({
    week: z
      .number()
      .int()
      .min(1)
      .max(53)
      .optional()
      .describe(
        'ISO calendar week of the promised date, e.g. 47. Defaults to the current week.',
      ),
    keyAccountsOnly: z
      .boolean()
      .optional()
      .describe('Only return orders of key accounts'),
  }),
  outputSchema: z.object({
    today: z.string(),
    week: z.number(),
    orders: z.array(orderSummarySchema),
  }),
  execute: async ({ week, keyAccountsOnly }) => {
    const targetWeek = week ?? isoWeek(DEMO_TODAY);
    const orders = listOrders()
      .filter((order) => isoWeek(order.promised) === targetWeek)
      .filter((order) => order.delayDays > 0)
      .filter((order) => !keyAccountsOnly || order.keyAccount)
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
    return { today: DEMO_TODAY, week: targetWeek, orders };
  },
});
