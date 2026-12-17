import type { ContextWithMastra } from '@mastra/core/server';

import { listAudit } from '../policy/audit-log.js';

export async function listAuditHandler(
  c: ContextWithMastra,
): Promise<Response> {
  return c.json({ entries: listAudit() });
}
