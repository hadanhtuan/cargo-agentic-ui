import type { ApprovalReceipt } from '../policy/approvals.js';
import {
  ORDER_SEED,
  type OrderRecord,
  type OrderStatus,
  type RecoveryKind,
  type RecoveryPlan,
  SLA_PENALTY_RATE,
} from './orders-data.js';

export interface AppliedRecovery {
  kind: RecoveryKind;
  title: string;
  bookingReference: string;
  summary: string;
  appliedAt: string;
  approvalId: string;
}

export interface OrderView {
  id: string;
  customer: string;
  keyAccount: boolean;
  contact: { name: string; role: string; email: string };
  from: string;
  to: string;
  carrier: string;
  mode: string;
  promised: string;
  eta: string;
  originalEta: string | null;
  delayDays: number;
  value: number;
  units: number;
  slaTier: string;
  status: OrderStatus;
  note: string;
  recovery: AppliedRecovery | null;
}

export interface SentEmail {
  orderId: string;
  to: string;
  subject: string;
  body: string;
  sentAt: string;
}

export type ApplyRecoveryResult =
  | { ok: true; order: OrderView; plan: RecoveryPlan }
  | { ok: false; code: string; result: string };

const DAY_MS = 24 * 60 * 60 * 1000;

const recoveries = new Map<string, AppliedRecovery>();
const sentEmails: SentEmail[] = [];

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function isoWeek(isoDate: string): number {
  const date = new Date(`${isoDate}T12:00:00Z`);
  const weekday = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.ceil(((date.getTime() - yearStart) / DAY_MS + 1) / 7);
}

export function formatDay(isoDate: string): string {
  return new Date(`${isoDate}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function penaltyFor(record: OrderRecord, delayDays: number): number {
  return Math.round(
    record.value * SLA_PENALTY_RATE[record.slaTier] * Math.max(delayDays, 0),
  );
}

export function findRecord(orderId: string): OrderRecord | undefined {
  const normalized = orderId.trim().toUpperCase();
  return ORDER_SEED.find((order) => order.id === normalized);
}

export function findPlan(
  record: OrderRecord,
  kind: RecoveryKind,
): RecoveryPlan | undefined {
  return record.recoveryPlans.find((plan) => plan.kind === kind);
}

function toView(record: OrderRecord): OrderView {
  const recovery = recoveries.get(record.id) ?? null;
  const plan = recovery ? findPlan(record, recovery.kind) : undefined;
  const eta = plan ? plan.arrives : record.eta;
  return {
    id: record.id,
    customer: record.customer,
    keyAccount: record.keyAccount,
    contact: record.contact,
    from: record.from,
    to: record.to,
    carrier: record.carrier,
    mode: record.mode,
    promised: record.promised,
    eta,
    originalEta: plan && plan.arrives !== record.eta ? record.eta : null,
    delayDays: plan
      ? plan.delayDaysAfter
      : Math.max(daysBetween(record.promised, record.eta), 0),
    value: record.value,
    units: record.units,
    slaTier: record.slaTier,
    status: plan ? plan.statusAfter : record.status,
    note: plan ? plan.noteAfter : record.reason,
    recovery,
  };
}

export function listOrders(): OrderView[] {
  return ORDER_SEED.map(toView);
}

export function getOrder(orderId: string): OrderView | undefined {
  const record = findRecord(orderId);
  return record ? toView(record) : undefined;
}

export function applyRecovery(
  orderId: string,
  kind: RecoveryKind,
  receipt: ApprovalReceipt,
): ApplyRecoveryResult {
  const record = findRecord(orderId);
  if (!record) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      result: `Order ${orderId} does not exist.`,
    };
  }
  const existing = recoveries.get(record.id);
  if (existing) {
    return {
      ok: false,
      code: 'ALREADY_RECOVERED',
      result: `${record.id} already has a recovery: ${existing.title} (${existing.bookingReference}).`,
    };
  }
  const plan = findPlan(record, kind);
  if (!plan) {
    return {
      ok: false,
      code: 'NOT_AVAILABLE',
      result: `There is no ${kind} option for ${record.id}.`,
    };
  }
  if (receipt.call.args['orderId'] !== record.id) {
    return {
      ok: false,
      code: 'APPROVAL_MISMATCH',
      result: `The approval does not cover ${record.id}. Nothing was booked.`,
    };
  }
  recoveries.set(record.id, {
    kind,
    title: plan.title,
    bookingReference: plan.bookingReference,
    summary: plan.resultSummary,
    appliedAt: new Date().toISOString(),
    approvalId: receipt.approvalId,
  });
  return { ok: true, order: toView(record), plan };
}

export function undoRecovery(orderId: string): OrderView | undefined {
  const record = findRecord(orderId);
  if (!record) {
    return undefined;
  }
  recoveries.delete(record.id);
  return toView(record);
}

export function recordEmail(
  email: Omit<SentEmail, 'sentAt'>,
): SentEmail | undefined {
  if (!findRecord(email.orderId)) {
    return undefined;
  }
  const sent = { ...email, sentAt: new Date().toISOString() };
  sentEmails.push(sent);
  return sent;
}
