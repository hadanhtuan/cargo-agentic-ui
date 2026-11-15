import { getBridge } from '@internal/ag-ui-server';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

import {
  type OrderRecord,
  type RecoveryKind,
  SLA_PENALTY_RATE,
} from '../data/orders-data.js';
import {
  daysBetween,
  findRecord,
  getOrder,
  penaltyFor,
} from '../data/orders-store.js';

export const RECOVERY_TOOL_BY_KIND: Record<RecoveryKind, string> = {
  split: 'splitShipment',
  expedite: 'expediteShipment',
  reschedule: 'rescheduleOrder',
};

interface DiagnosisStep {
  tool: string;
  label: string;
  run: (record: OrderRecord) => Record<string, unknown> & { summary: string };
}

const STEP_DELAY_MS = 800;

const STEPS: DiagnosisStep[] = [
  {
    tool: 'trackShipment',
    label: 'Track the shipment',
    run: (record) => ({
      summary: record.trackingSummary,
      reference: record.shipmentReference,
      events: record.events,
    }),
  },
  {
    tool: 'getCarrierEvents',
    label: 'Read carrier events',
    run: (record) => ({ summary: record.carrierSummary }),
  },
  {
    tool: 'checkStock',
    label: 'Check stock in other warehouses',
    run: (record) => ({
      summary:
        record.stock.length > 0
          ? record.stock
              .map((location) => `${location.site} · ${location.units} units`)
              .join(' · ')
          : 'No spare stock in other warehouses',
      stock: record.stock,
    }),
  },
  {
    tool: 'estimateImpact',
    label: 'Estimate customer impact',
    run: (record) => ({
      summary: `${record.slaTier} SLA · ${record.customerNeed}`,
    }),
  },
];

const timelineEntrySchema = z.object({
  date: z.string(),
  label: z.string(),
  state: z.enum(['done', 'alert', 'promise', 'future']),
});

const optionSchema = z.object({
  kind: z.enum(['split', 'expedite', 'reschedule']),
  tool: z.string(),
  title: z.string(),
  description: z.string(),
  arrives: z.string(),
  extraCost: z.number(),
  penalty: z.number(),
  recommended: z.boolean(),
});

const diagnosisSchema = z.union([
  z.object({
    ok: z.literal(true),
    orderId: z.string(),
    customer: z.string(),
    contact: z.object({ name: z.string(), role: z.string() }),
    alreadyRecovered: z.string().nullable(),
    rootCause: z.object({ label: z.string(), summary: z.string() }),
    timeline: z.array(timelineEntrySchema),
    impact: z.object({
      delayDays: z.number(),
      penalty: z.number(),
      penaltyRule: z.string(),
      lineStopRisk: z.enum(['likely', 'possible', 'unlikely']),
      customerNeed: z.string(),
      slaTier: z.string(),
      keyAccount: z.boolean(),
    }),
    options: z.array(optionSchema),
    steps: z.array(
      z.object({ tool: z.string(), label: z.string(), summary: z.string() }),
    ),
  }),
  z.object({ ok: z.literal(false), code: z.string(), result: z.string() }),
]);

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const diagnoseDelayTool = createTool({
  id: 'diagnoseDelay',
  description:
    'Finds out why a sales order is late or at risk. Tracks the shipment, reads carrier events, checks stock in other warehouses and estimates the customer impact. Returns the root cause, the shipment timeline, the impact if nothing changes and the recovery options with their recovery tool.',
  inputSchema: z.object({
    orderId: z.string().describe('Sales order id, e.g. SO-10482'),
  }),
  outputSchema: diagnosisSchema,
  execute: async ({ orderId }, context) => {
    const record = findRecord(orderId);
    if (!record) {
      return {
        ok: false as const,
        code: 'NOT_FOUND',
        result: `Order ${orderId} does not exist.`,
      };
    }

    const bridge = getBridge(context?.requestContext);
    const steps: { tool: string; label: string; summary: string }[] = [];

    for (const step of STEPS) {
      const stepName = `${record.id}/${step.tool}`;
      bridge?.emit({ stepName, kind: 'started' });
      await wait(STEP_DELAY_MS);
      const result = step.run(record);
      bridge?.emitToolCall({
        toolName: step.tool,
        args: { orderId: record.id },
        result,
        stepName: 'diagnoseDelay',
      });
      bridge?.emit({ stepName, kind: 'finished' });
      steps.push({
        tool: step.tool,
        label: step.label,
        summary: result.summary,
      });
    }

    const delayDays = Math.max(daysBetween(record.promised, record.eta), 0);
    const recovery = getOrder(record.id)?.recovery;

    return {
      ok: true as const,
      orderId: record.id,
      customer: record.customer,
      contact: record.contact,
      alreadyRecovered: recovery
        ? `${recovery.title} (${recovery.bookingReference})`
        : null,
      rootCause: { label: record.reason, summary: record.rootCause },
      timeline: record.events,
      impact: {
        delayDays,
        penalty: penaltyFor(record, delayDays),
        penaltyRule: `${SLA_PENALTY_RATE[record.slaTier] * 100}% of order value per day late`,
        lineStopRisk: record.lineStopRisk,
        customerNeed: record.customerNeed,
        slaTier: record.slaTier,
        keyAccount: record.keyAccount,
      },
      options: record.recoveryPlans.map((plan) => ({
        kind: plan.kind,
        tool: RECOVERY_TOOL_BY_KIND[plan.kind],
        title: plan.title,
        description: plan.description,
        arrives: plan.arrives,
        extraCost: plan.extraCost,
        penalty: penaltyFor(record, plan.delayDaysAfter),
        recommended: plan.recommended,
      })),
      steps,
    };
  },
});
