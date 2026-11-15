import type { AbstractAgent, BaseEvent, RunAgentInput } from '@ag-ui/client';
import { transformChunks } from '@ag-ui/client';
import type { ContextWithMastra } from '@mastra/core/server';

export interface SseWriter {
  writeSSE(message: { data: string }): Promise<void>;
}

export type ParseRunAgentInputResult =
  { ok: true; input: RunAgentInput } | { ok: false; response: Response };

export async function parseRunAgentInput(
  c: ContextWithMastra,
): Promise<ParseRunAgentInputResult> {
  let input: RunAgentInput;
  try {
    input = (await c.req.json()) as RunAgentInput;
  } catch {
    return {
      ok: false,
      response: c.json(
        { error: 'invalid_request', message: 'Invalid JSON body' },
        400,
      ),
    };
  }

  if (!input?.threadId || !input?.runId || !Array.isArray(input.messages)) {
    return {
      ok: false,
      response: c.json(
        {
          error: 'invalid_request',
          message: 'Missing threadId, runId, or messages',
        },
        400,
      ),
    };
  }

  return { ok: true, input };
}

export async function streamAgentEvents(
  sse: SseWriter,
  agent: AbstractAgent,
  input: RunAgentInput,
): Promise<void> {
  await new Promise<void>((resolve) => {
    let writeQueue: Promise<void> = Promise.resolve();

    agent
      .run(input)
      .pipe(transformChunks(false))
      .subscribe({
        next(event: BaseEvent) {
          writeQueue = writeQueue
            .then(() => sse.writeSSE({ data: JSON.stringify(event) }))
            .catch(() => undefined);
        },
        error(err: unknown) {
          writeQueue = writeQueue
            .then(() =>
              sse.writeSSE({
                data: JSON.stringify({
                  type: 'RUN_ERROR',
                  message: err instanceof Error ? err.message : String(err),
                  code: 'run_error',
                }),
              }),
            )
            .catch(() => undefined);
          writeQueue.finally(() => resolve());
        },
        complete() {
          writeQueue.finally(() => resolve());
        },
      });
  });
}
