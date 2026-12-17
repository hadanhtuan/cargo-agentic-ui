import type { RequestContext } from '@mastra/core/request-context';

export const AG_UI_BRIDGE_KEY = 'agUiBridge';

export type AgUiStepEventKind = 'started' | 'finished';

export type AgUiState = Record<string, unknown>;

export interface AgUiStepEvent {
  stepName: string;
  kind: AgUiStepEventKind;
}

export interface AgUiToolCallEvent {
  toolCallId?: string;
  toolName: string;
  args?: unknown;
  result?: unknown;
  stepName?: string;
}

export interface AgUiBridge {
  emit(event: AgUiStepEvent): void;
  emitToolCall(event: AgUiToolCallEvent): void;
  updateState(update: (state: AgUiState) => AgUiState): void;
}

interface BridgeAwareRequestContext {
  set?(key: string, value: unknown): void;
  get?(key: string): unknown;
}

export function attachBridge(
  requestContext: RequestContext,
  bridge: AgUiBridge,
): void {
  const ctx = requestContext as unknown as BridgeAwareRequestContext;
  ctx.set?.(AG_UI_BRIDGE_KEY, bridge);
}

export function getBridge(
  requestContext: RequestContext | undefined,
): AgUiBridge | undefined {
  if (!requestContext) {
    return undefined;
  }
  const ctx = requestContext as unknown as BridgeAwareRequestContext;
  const candidate = ctx.get?.(AG_UI_BRIDGE_KEY);
  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof (candidate as { emit?: unknown }).emit === 'function' &&
    typeof (candidate as { emitToolCall?: unknown }).emitToolCall ===
      'function' &&
    typeof (candidate as { updateState?: unknown }).updateState === 'function'
  ) {
    return candidate as AgUiBridge;
  }
  return undefined;
}
