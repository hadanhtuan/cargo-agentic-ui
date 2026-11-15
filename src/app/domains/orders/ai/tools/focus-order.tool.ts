import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { z } from 'zod';

import { createFrontendTool } from '../../../shared/util-copilotkit/tool-definition';
import { OrderStore } from '../../data/order-store';

const focusOrderSchema = z.object({
  orderId: z.string().describe('Sales order id, e.g. SO-10482'),
});

export type FocusOrderArgs = z.infer<typeof focusOrderSchema>;

export const focusOrderTool = createFrontendTool({
  name: 'focusOrder',
  description: `
    Highlights an order in the table and scrolls it into view, so the user sees
    which order you are working on. Call it before you diagnose an order.
  `,
  parameters: focusOrderSchema,
  handler: async ({ orderId }) => {
    const store = inject(OrderStore);
    const document = inject(DOCUMENT);
    const order = store.findOrder(orderId);
    if (!order) {
      return { ok: false, result: `Order ${orderId} is not on the desk.` };
    }
    store.focus(order.id);
    document
      .getElementById(`order-${order.id}`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return { ok: true, orderId: order.id };
  },
});
