export type OrderStatus =
  'late' | 'risk' | 'watch' | 'mitigated' | 'expedited' | 'rescheduled';

export type RecoveryKind = 'split' | 'expedite' | 'reschedule';

export type StatusTone = 'late' | 'risk' | 'ok' | 'watch';

export interface AppliedRecovery {
  kind: RecoveryKind;
  title: string;
  bookingReference: string;
  summary: string;
  appliedAt: string;
}

export interface Order {
  id: string;
  customer: string;
  keyAccount: boolean;
  contact: { name: string; role: string };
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

export interface OrderFilter {
  label: string;
  orderIds: readonly string[];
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

export function recoveryToolFor(kind: RecoveryKind): string {
  switch (kind) {
    case 'split':
      return 'splitShipment';
    case 'expedite':
      return 'expediteShipment';
    case 'reschedule':
      return 'rescheduleOrder';
  }
}
