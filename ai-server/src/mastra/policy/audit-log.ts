import type { ToolEvent, ToolSide } from '@internal/ag-ui-server';

export type AuditEvent =
  | ToolEvent['type']
  | 'approval-requested'
  | 'approved'
  | 'rejected'
  | 'refused'
  | 'executed';

export interface AuditEntry {
  id: number;
  at: string;
  event: AuditEvent;
  tool: string;
  side: ToolSide;
  threadId: string | null;
  toolCallId: string | null;
  detail: unknown;
}

export type AuditInput = Omit<AuditEntry, 'id' | 'at'>;

const RESULT_FIELDS = [
  'ok',
  'code',
  'result',
  'orderId',
  'bookingReference',
  'summary',
] as const;

const entries: AuditEntry[] = [];

function summarizeResult(result: unknown): unknown {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return result ?? null;
  }
  const record = result as Record<string, unknown>;
  const summary = Object.fromEntries(
    RESULT_FIELDS.filter((field) => field in record).map((field) => [
      field,
      record[field],
    ]),
  );
  return Object.keys(summary).length > 0
    ? summary
    : { fields: Object.keys(record) };
}

export function recordAudit(entry: AuditInput): void {
  entries.push({
    id: entries.length + 1,
    at: new Date().toISOString(),
    ...entry,
  });
}

export function recordToolEvent(event: ToolEvent): void {
  recordAudit({
    event: event.type,
    tool: event.toolName ?? 'unknown',
    side: event.side ?? 'server',
    threadId: event.threadId,
    toolCallId: event.toolCallId ?? null,
    detail:
      event.type === 'result'
        ? summarizeResult(event.result)
        : (event.args ?? event.payload ?? null),
  });
}

export function listAudit(): readonly AuditEntry[] {
  return entries;
}
