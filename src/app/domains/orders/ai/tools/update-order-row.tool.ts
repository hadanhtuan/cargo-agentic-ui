import { inject } from '@angular/core';
import { z } from 'zod';

import { createFrontendTool } from '../../../shared/util-copilotkit/tool-definition';
import { OrderClient } from '../../data/order-client';
import { OrderStore } from '../../data/order-store';

const updateOrderRowSchema = z.object({
  orderId: z.string().describe('Sales order id, e.g. SO-10482'),
});

export type UpdateOrderRowArgs = z.infer<typeof updateOrderRowSchema>;

export const updateOrderRowTool = createFrontendTool({
  name: 'updateOrderRow',
  description: `
    Reloads one order from the order service and updates its row, the key
    figures and the carrier chart on the exception desk. Call it after a
    recovery tool succeeded.
  `,
  parameters: updateOrderRowSchema,
  followUp: false,
  handler: async ({ orderId }) => {
    const store = inject(OrderStore);
    const client = inject(OrderClient);
    try {
      const order = await client.loadOrder(orderId);
      store.upsert(order, true);
      return {
        ok: true,
        orderId: order.id,
        status: order.status,
        eta: order.eta,
      };
    } catch {
      return { ok: false, result: `Could not reload ${orderId}.` };
    }
  },
});
