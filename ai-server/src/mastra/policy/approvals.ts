import { randomUUID } from 'node:crypto';

import { recordAudit } from './audit-log.js';
import { type AsksFirstToolId, TOOL_TIERS } from './tool-tiers.js';

export type ApprovalDecision = 'approve' | 'reject';

export interface ApprovedCall {
  tool: AsksFirstToolId;
  args: Record<string, unknown>;
}

export interface ApprovalRequest extends ApprovedCall {
  threadId: string | null;
  toolCallId: string | null;
}

export interface ApprovalReceipt {
  approvalId: string;
  call: ApprovedCall;
  approvedAt: string;
}

export type ApprovalOutcome =
  | { ok: true; decision: 'approve'; receipt: ApprovalReceipt }
  | { ok: true; decision: 'reject' }
  | { ok: false; code: string; result: string };

type ApprovalStatus = 'pending' | 'approved' | 'rejected';

interface ApprovalRecord {
  id: string;
  request: ApprovalRequest;
  fingerprint: string;
  status: ApprovalStatus;
}

const approvals = new Map<string, ApprovalRecord>();

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, sortKeys(entry)]),
    );
  }
  return value;
}

function fingerprint(call: ApprovedCall): string {
  return JSON.stringify([call.tool, sortKeys(call.args)]);
}

function audit(
  event: 'approval-requested' | 'approved' | 'rejected' | 'refused',
  request: ApprovalRequest,
  detail: Record<string, unknown>,
): void {
  recordAudit({
    event,
    tool: request.tool,
    side: 'server',
    threadId: request.threadId,
    toolCallId: request.toolCallId,
    detail: { args: request.args, ...detail },
  });
}

function refuse(
  request: ApprovalRequest,
  approvalId: unknown,
  code: string,
  result: string,
): ApprovalOutcome {
  audit('refused', request, { approvalId: approvalId ?? null, code });
  return { ok: false, code, result };
}

export function requestApproval(request: ApprovalRequest): string {
  if (TOOL_TIERS[request.tool] !== 'asks-first') {
    throw new Error(`${request.tool} is not an asks-first tool.`);
  }
  const id = randomUUID();
  approvals.set(id, {
    id,
    request,
    fingerprint: fingerprint(request),
    status: 'pending',
  });
  audit('approval-requested', request, { approvalId: id });
  return id;
}

export function resolveApproval(
  approvalId: unknown,
  decision: unknown,
  request: ApprovalRequest,
): ApprovalOutcome {
  const record =
    typeof approvalId === 'string' ? approvals.get(approvalId) : undefined;
  if (!record) {
    return refuse(
      request,
      approvalId,
      'APPROVAL_UNKNOWN',
      'There is no approval on the server for this call. Nothing was booked.',
    );
  }
  if (record.status !== 'pending') {
    return refuse(
      request,
      approvalId,
      'APPROVAL_USED',
      'This approval was already decided. Nothing was booked.',
    );
  }
  if (record.fingerprint !== fingerprint(request)) {
    return refuse(
      request,
      approvalId,
      'APPROVAL_MISMATCH',
      'The approval was given for a different call or different arguments. Nothing was booked.',
    );
  }
  if (decision !== 'approve' && decision !== 'reject') {
    return refuse(
      request,
      approvalId,
      'APPROVAL_INVALID',
      'The approval decision is missing. Nothing was booked.',
    );
  }

  if (decision === 'reject') {
    record.status = 'rejected';
    audit('rejected', request, { approvalId: record.id });
    return { ok: true, decision };
  }

  record.status = 'approved';
  audit('approved', request, { approvalId: record.id });
  return {
    ok: true,
    decision,
    receipt: {
      approvalId: record.id,
      call: { tool: record.request.tool, args: record.request.args },
      approvedAt: new Date().toISOString(),
    },
  };
}
