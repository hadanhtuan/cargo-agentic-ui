export type ToolEventType = 'call' | 'result' | 'paused' | 'resumed';

export type ToolSide = 'server' | 'browser';

export interface ToolEvent {
  type: ToolEventType;
  threadId: string;
  runId: string;
  toolCallId?: string;
  toolName?: string;
  side?: ToolSide;
  args?: unknown;
  result?: unknown;
  payload?: unknown;
}

export type ToolEventListener = (event: ToolEvent) => void;
