import { type ContextWithMastra, registerApiRoute } from '@mastra/core/server';
import { streamSSE } from 'hono/streaming';

import { parseRunAgentInput, streamAgentEvents } from './ag-ui-stream.js';
import { getExtendedLocalAgent } from './extended-mastra-agent.js';
import type { ToolEventListener } from './tool-events.js';

export interface RegisterCopilotKitOptions {
  path: string;
  agentId: string;
  onToolEvent?: ToolEventListener;
}

export function registerCopilotKit(options: RegisterCopilotKitOptions) {
  return registerApiRoute(options.path, {
    method: 'POST',
    handler: async (c: ContextWithMastra): Promise<Response> => {
      const parsed = await parseRunAgentInput(c);
      if (!parsed.ok) {
        return parsed.response;
      }

      const agent = getExtendedLocalAgent({
        mastra: c.get('mastra'),
        agentId: options.agentId,
        resourceId: parsed.input.threadId,
        requestContext: c.get('requestContext'),
        onToolEvent: options.onToolEvent,
      });

      return streamSSE(
        c as unknown as Parameters<typeof streamSSE>[0],
        async (sse) => {
          await streamAgentEvents(sse, agent, parsed.input);
        },
      );
    },
  });
}
