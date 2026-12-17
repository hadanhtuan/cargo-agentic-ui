export type OrderStatus =
  'late' | 'risk' | 'watch' | 'mitigated' | 'expedited' | 'rescheduled';

export type RecoveryKind = 'split' | 'air' | 'expedite' | 'reschedule';

export type StatusTone = 'late' | 'risk' | 'ok' | 'watch';

export interface AppliedRecovery {
  kind: RecoveryKind;
  title: string;
  bookingReference: string;
  summary: string;
  appliedAt: string;
  approvalId: string;
}

export interface Order {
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

export interface OrderCriteria {
  keyAccountsOnly: boolean;
  lateOnly: boolean;
}

export interface OrderFilter extends OrderCriteria {
  label: string;
  orderIds: readonly string[];
}

export type BookingStatus = 'draft' | 'booked' | 'rejected';

export interface Booking {
  orderId: string;
  tool: string;
  title: string;
  status: BookingStatus;
  reference: string | null;
}

export type AgentStatus = 'idle' | 'working' | 'waiting' | 'done';

export interface AgentFindings {
  orderId: string;
  tracking: string | null;
  stock: string | null;
}

export interface AgentActivity {
  status: AgentStatus;
  line: string | null;
  findings: AgentFindings | null;
}

export interface StatusPresentation {
  tone: StatusTone;
  label: string;
}

export const STATUS_PRESENTATION: Record<OrderStatus, StatusPresentation> = {
  late: { tone: 'late', label: 'Late' },
  risk: { tone: 'risk', label: 'At risk' },
  watch: { tone: 'watch', label: 'Watch' },
  mitigated: { tone: 'ok', label: 'Mitigated' },
  expedited: { tone: 'risk', label: 'Expedited' },
  rescheduled: { tone: 'watch', label: 'Rescheduled' },
};

export const AT_RISK_STATUSES: readonly OrderStatus[] = [
  'late',
  'risk',
  'expedited',
];

export function isAtRisk(order: Order): boolean {
  return AT_RISK_STATUSES.includes(order.status) && order.delayDays > 0;
}

export function isLate(order: Order): boolean {
  return order.delayDays > 0;
}

export function matchesCriteria(
  order: Order,
  criteria: OrderCriteria,
): boolean {
  return (
    (!criteria.keyAccountsOnly || order.keyAccount) &&
    (!criteria.lateOnly || isLate(order))
  );
}

export function filterLabel(criteria: OrderCriteria): string {
  return [
    criteria.lateOnly ? 'Late' : null,
    criteria.keyAccountsOnly ? 'Key accounts' : null,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

export function recoveryToolFor(kind: RecoveryKind): string {
  switch (kind) {
    case 'split':
      return 'splitShipment';
    case 'air':
      return 'expediteByAir';
    case 'expedite':
      return 'expediteShipment';
    case 'reschedule':
      return 'rescheduleOrder';
  }
}
