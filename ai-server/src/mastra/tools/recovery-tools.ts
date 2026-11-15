import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

import type { RecoveryKind } from '../data/orders-data.js';
import {
  applyRecovery,
  findPlan,
  findRecord,
  getOrder,
} from '../data/orders-store.js';

const resultSchema = z.union([
  z.object({
    ok: z.literal(true),
    result: z.string(),
    orderId: z.string(),
    kind: z.enum(['split', 'expedite', 'reschedule']),
    title: z.string(),
    bookingReference: z.string(),
    summary: z.string(),
    arrives: z.string(),
    extraCost: z.number(),
    customer: z.string(),
    contact: z.object({ name: z.string(), role: z.string() }),
  }),
  z.object({
    ok: z.literal(false),
    result: z.string(),
    code: z.string(),
  }),
]);

const suspendOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  payload: z.record(z.string(), z.unknown()),
  variant: z.enum(['primary', 'default']),
});

const suspendSchema = z.object({
  orderId: z.string(),
  title: z.string(),
  message: z.string(),
  items: z.array(z.object({ label: z.string(), value: z.string() })),
  options: z.array(suspendOptionSchema),
});

const resumeSchema = z.object({
  decision: z.enum(['approve', 'reject']),
});

interface RecoveryToolDefinition {
  id: string;
  kind: RecoveryKind;
  description: string;
}

function createRecoveryTool(definition: RecoveryToolDefinition) {
  return createTool({
    id: definition.id,
    description: `${definition.description} Spends money and changes the order, so it always pauses for the user's approval; the approval card shows every action. Fails if the order has no such option or already has a recovery.`,
    inputSchema: z.object({
      orderId: z.string().describe('Sales order id, e.g. SO-10482'),
    }),
    outputSchema: resultSchema,
    suspendSchema,
    resumeSchema,
    execute: async ({ orderId }, context) => {
      const resumeData = context?.agent?.resumeData;
      const suspend = context?.agent?.suspend;

      const record = findRecord(orderId);
      if (!record) {
        return {
          ok: false as const,
          code: 'NOT_FOUND',
          result: `Order ${orderId} does not exist.`,
        };
      }

      const plan = findPlan(record, definition.kind);
      if (!plan) {
        return {
          ok: false as const,
          code: 'NOT_AVAILABLE',
          result: `There is no ${definition.kind} option for ${record.id}.`,
        };
      }

      if (resumeData?.decision === 'reject') {
        return {
          ok: false as const,
          code: 'USER_REJECTED',
          result: `The user rejected "${plan.title}" for ${record.id}. Nothing was booked.`,
        };
      }

      const existing = getOrder(record.id)?.recovery;
      if (existing) {
        return {
          ok: false as const,
          code: 'ALREADY_RECOVERED',
          result: `${record.id} already has a recovery: ${existing.title} (${existing.bookingReference}).`,
        };
      }

      if (resumeData?.decision !== 'approve') {
        await suspend?.({
          orderId: record.id,
          title: `${plan.title} for ${record.id}`,
          message: 'Copilot waits here until you decide.',
          items: [
            ...plan.approvalItems,
            { label: 'Customer', value: record.customer },
          ],
          options: [
            {
              id: 'approve',
              label: 'Approve and book',
              payload: { decision: 'approve' },
              variant: 'primary',
            },
            {
              id: 'reject',
              label: 'Reject',
              payload: { decision: 'reject' },
              variant: 'default',
            },
          ],
        });
        return {
          ok: false as const,
          code: 'AWAITING_APPROVAL',
          result: 'Awaiting user approval.',
        };
      }

      const applied = applyRecovery(record.id, definition.kind);
      if (!applied.ok) {
        return applied;
      }

      return {
        ok: true as const,
        result: `${plan.title} booked for ${record.id} (${plan.bookingReference}): ${plan.resultSummary}.`,
        orderId: record.id,
        kind: plan.kind,
        title: plan.title,
        bookingReference: plan.bookingReference,
        summary: plan.resultSummary,
        arrives: plan.arrives,
        extraCost: plan.extraCost,
        customer: record.customer,
        contact: record.contact,
      };
    },
  });
}

export const splitShipmentTool = createRecoveryTool({
  id: 'splitShipment',
  kind: 'split',
  description:
    'Splits the order: ships part of the units from another warehouse now and sends the rest when the original shipment arrives.',
});

export const expediteShipmentTool = createRecoveryTool({
  id: 'expediteShipment',
  kind: 'expedite',
  description:
    'Expedites the order with a faster transport (air freight, express vans, a direct truck or an extra dock slot).',
});

export const rescheduleOrderTool = createRecoveryTool({
  id: 'rescheduleOrder',
  kind: 'reschedule',
  description:
    'Confirms the new delivery date to the customer and issues a goodwill credit note.',
});
