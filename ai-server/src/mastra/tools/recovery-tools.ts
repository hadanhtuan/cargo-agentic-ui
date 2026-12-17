import { type AgUiBridge, getBridge } from '@internal/ag-ui-server';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

import type { RecoveryKind } from '../data/orders-data.js';
import {
  applyRecovery,
  findPlan,
  findRecord,
  getOrder,
} from '../data/orders-store.js';
import {
  type ApprovalRequest,
  requestApproval,
  resolveApproval,
} from '../policy/approvals.js';
import { recordAudit } from '../policy/audit-log.js';
import { type AsksFirstToolId, TOOL_TIERS } from '../policy/tool-tiers.js';

const recoveryKindSchema = z.enum(['split', 'air', 'expedite', 'reschedule']);

const resultSchema = z.union([
  z.object({
    ok: z.literal(true),
    result: z.string(),
    orderId: z.string(),
    kind: recoveryKindSchema,
    title: z.string(),
    bookingReference: z.string(),
    summary: z.string(),
    arrives: z.string(),
    extraCost: z.number(),
    customer: z.string(),
    contact: z.object({
      name: z.string(),
      role: z.string(),
      email: z.string(),
    }),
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
  approvalId: z.string(),
  call: z.object({
    tool: z.string(),
    args: z.record(z.string(), z.unknown()),
  }),
  title: z.string(),
  message: z.string(),
  items: z.array(z.object({ label: z.string(), value: z.string() })),
  options: z.array(suspendOptionSchema),
});

const resumeSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  approvalId: z.string(),
});

type BookingStatus = 'draft' | 'booked' | 'rejected';

interface BookingState {
  orderId: string;
  tool: string;
  title: string;
  status: BookingStatus;
  reference: string | null;
}

interface RecoveryToolDefinition {
  id: AsksFirstToolId;
  kind: RecoveryKind;
  description: string;
}

function setBooking(
  bridge: AgUiBridge | undefined,
  booking: BookingState,
): void {
  bridge?.updateState((state) => {
    const bookings = state['bookings'];
    return {
      ...state,
      bookings: {
        ...(bookings && typeof bookings === 'object' ? bookings : {}),
        [booking.orderId]: booking,
      },
    };
  });
}

function createRecoveryTool(definition: RecoveryToolDefinition) {
  if (TOOL_TIERS[definition.id] !== 'asks-first') {
    throw new Error(`Booking tool ${definition.id} must be asks-first.`);
  }

  return createTool({
    id: definition.id,
    description: `${definition.description} Spends money and changes the order, so it always pauses for the user's approval of this exact call; the server books only after that approval. Fails if the order has no such option or already has a recovery.`,
    inputSchema: z.object({
      orderId: z.string().describe('Sales order id, e.g. SO-10482'),
    }),
    outputSchema: resultSchema,
    suspendSchema,
    resumeSchema,
    execute: async ({ orderId }, context) => {
      const agent = context?.agent;
      const resumeData = agent?.resumeData;
      const bridge = getBridge(context?.requestContext);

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

      const existing = getOrder(record.id)?.recovery;
      if (existing) {
        return {
          ok: false as const,
          code: 'ALREADY_RECOVERED',
          result: `${record.id} already has a recovery: ${existing.title} (${existing.bookingReference}).`,
        };
      }

      const request: ApprovalRequest = {
        tool: definition.id,
        args: { orderId: record.id },
        threadId: agent?.threadId ?? null,
        toolCallId: agent?.toolCallId ?? null,
      };
      const booking: BookingState = {
        orderId: record.id,
        tool: definition.id,
        title: plan.title,
        status: 'draft',
        reference: null,
      };

      if (!resumeData) {
        const approvalId = requestApproval(request);
        setBooking(bridge, booking);
        await agent?.suspend({
          orderId: record.id,
          approvalId,
          call: { tool: request.tool, args: request.args },
          title: `${plan.title} for ${record.id}`,
          message:
            "I've prepared the booking draft for you to approve. Nothing is booked until you do.",
          items: [
            ...plan.approvalItems,
            { label: 'Customer', value: record.customer },
          ],
          options: [
            {
              id: 'approve',
              label: 'Approve',
              payload: { decision: 'approve', approvalId },
              variant: 'primary',
            },
            {
              id: 'reject',
              label: 'Reject',
              payload: { decision: 'reject', approvalId },
              variant: 'default',
            },
          ],
        });
        return {
          ok: false as const,
          code: 'AWAITING_APPROVAL',
          result: 'Awaiting user approval. Nothing is booked yet.',
        };
      }

      const outcome = resolveApproval(
        resumeData.approvalId,
        resumeData.decision,
        request,
      );
      if (!outcome.ok) {
        setBooking(bridge, { ...booking, status: 'rejected' });
        return {
          ok: false as const,
          code: outcome.code,
          result: outcome.result,
        };
      }

      if (outcome.decision === 'reject') {
        setBooking(bridge, { ...booking, status: 'rejected' });
        return {
          ok: false as const,
          code: 'USER_REJECTED',
          result: `The user rejected "${plan.title}" for ${record.id}. Nothing was booked.`,
        };
      }

      const applied = applyRecovery(
        record.id,
        definition.kind,
        outcome.receipt,
      );
      if (!applied.ok) {
        return applied;
      }

      recordAudit({
        event: 'executed',
        tool: definition.id,
        side: 'server',
        threadId: request.threadId,
        toolCallId: request.toolCallId,
        detail: {
          args: request.args,
          approvalId: outcome.receipt.approvalId,
          bookingReference: plan.bookingReference,
        },
      });
      setBooking(bridge, {
        ...booking,
        status: 'booked',
        reference: plan.bookingReference,
      });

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
    'Books a split delivery: ships part of the units from another warehouse now and sends the rest when the original shipment arrives.',
});

export const expediteByAirTool = createRecoveryTool({
  id: 'expediteByAir',
  kind: 'air',
  description:
    'Books air freight: flies replacement units to the customer and puts the delayed shipment into stock when it arrives.',
});

export const expediteShipmentTool = createRecoveryTool({
  id: 'expediteShipment',
  kind: 'expedite',
  description:
    'Expedites the order over land with a faster transport (express vans, a direct truck or an extra dock slot).',
});

export const rescheduleOrderTool = createRecoveryTool({
  id: 'rescheduleOrder',
  kind: 'reschedule',
  description:
    'Confirms the new delivery date to the customer and issues a goodwill credit note.',
});
