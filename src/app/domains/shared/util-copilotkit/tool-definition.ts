import {
  type FrontendToolConfig,
  type RenderToolCallConfig,
} from '@copilotkit/angular';

const TERMINAL_TOOL_HINT =
  `\n\nCalling this tool ENDS your turn — the agent is not invoked again ` +
  `afterwards. Do all data gathering and other tool calls BEFORE it, and emit ` +
  `it (together with any other end-of-turn widgets) as the LAST tool calls of ` +
  `the turn.`;

export function createFrontendTool<Args extends Record<string, unknown>>(
  tool: FrontendToolConfig<Args>,
): FrontendToolConfig<Args> {
  if (
    tool.followUp === false &&
    !tool.description.includes(TERMINAL_TOOL_HINT)
  ) {
    return { ...tool, description: tool.description + TERMINAL_TOOL_HINT };
  }
  return tool;
}

export function createRenderToolCall<Args extends Record<string, unknown>>(
  toolCall: RenderToolCallConfig<Args>,
): RenderToolCallConfig<Args> {
  return toolCall;
}
