import type { ContextWithMastra } from '@mastra/core/server';

import {
  getOrder,
  listOrders,
  recordEmail,
  undoRecovery,
} from '../data/orders-store.js';
import { recordAudit } from '../policy/audit-log.js';

interface EmailBody {
  to?: unknown;
  subject?: unknown;
  body?: unknown;
}

function notFound(c: ContextWithMastra, orderId: string): Response {
  return c.json(
    { error: 'not_found', message: `Order ${orderId} does not exist.` },
    404,
  );
}

export async function listOrdersHandler(
  c: ContextWithMastra,
): Promise<Response> {
  return c.json({ orders: listOrders() });
}

export async function getOrderHandler(c: ContextWithMastra): Promise<Response> {
  const orderId = c.req.param('orderId') ?? '';
  const order = getOrder(orderId);
  return order ? c.json({ order }) : notFound(c, orderId);
}

export async function undoRecoveryHandler(
  c: ContextWithMastra,
): Promise<Response> {
  const orderId = c.req.param('orderId') ?? '';
  const order = undoRecovery(orderId);
  if (!order) {
    return notFound(c, orderId);
  }
  recordAudit({
    event: 'executed',
    tool: 'undoRecovery',
    side: 'browser',
    threadId: null,
    toolCallId: null,
    detail: { orderId: order.id, by: 'user' },
  });
  return c.json({ order });
}

export async function sendEmailHandler(
  c: ContextWithMastra,
): Promise<Response> {
  const orderId = c.req.param('orderId') ?? '';
  let body: EmailBody;
  try {
    body = (await c.req.json()) as EmailBody;
  } catch {
    return c.json({ error: 'invalid_request', message: 'Invalid JSON' }, 400);
  }
  if (
    typeof body.to !== 'string' ||
    typeof body.subject !== 'string' ||
    typeof body.body !== 'string'
  ) {
    return c.json(
      { error: 'invalid_request', message: 'to, subject and body are needed' },
      400,
    );
  }
  const sent = recordEmail({
    orderId,
    to: body.to,
    subject: body.subject,
    body: body.body,
  });
  if (!sent) {
    return notFound(c, orderId);
  }
  recordAudit({
    event: 'executed',
    tool: 'sendEmail',
    side: 'browser',
    threadId: null,
    toolCallId: null,
    detail: {
      orderId: sent.orderId,
      to: sent.to,
      subject: sent.subject,
      by: 'user',
    },
  });
  return c.json({ email: sent });
}
