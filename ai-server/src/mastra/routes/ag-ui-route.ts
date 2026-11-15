import { getExtendedLocalAgent } from '@internal/ag-ui-server';
import type { ContextWithMastra } from '@mastra/core/server';
import { streamSSE } from 'hono/streaming';

import { parseRunAgentInput, streamAgentEvents } from './ag-ui-stream.js';

export async function agUiRouteHandler(
  c: ContextWithMastra,
): Promise<Response> {
  const parsed = await parseRunAgentInput(c);
  if (!parsed.ok) {
    return parsed.response;
  }

  const agent = getExtendedLocalAgent({
    mastra: c.get('mastra'),
    agentId: c.req.param('agentId') ?? '',
    resourceId: parsed.input.threadId,
    requestContext: c.get('requestContext'),
  });

  return streamSSE(
    c as unknown as Parameters<typeof streamSSE>[0],
    async (sse) => {
      await streamAgentEvents(sse, agent, parsed.input);
    },
  );
}
