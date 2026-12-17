import { randomUUID } from '@ag-ui/client';
import { type Context } from '@ag-ui/core';
import {
  EnvironmentInjector,
  inject,
  runInInjectionContext,
} from '@angular/core';
import {
  CopilotKit,
  type FrontendToolConfig,
  registerFrontendTool,
  registerRenderToolCall,
  type RenderToolCallConfig,
} from '@copilotkit/angular';

import { AppHttpAgent } from './app-http-agent';
import { type ToolLabel, ToolLabels } from './tool-labels';
import { ToolRow, toolRow } from './tool-row';

export interface InitAgentStoreConfig {
  agentId: string;
  url: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  frontendTools?: readonly FrontendToolConfig<any>[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  toolCallRenderer?: readonly RenderToolCallConfig<any>[];
  toolLabels?: Readonly<Record<string, ToolLabel>>;
  forwardedProps?: () => Record<string, unknown>;
  context?: () => readonly Context[];
  useServerMemory?: boolean;
}

export function initAgentStore(config: InitAgentStoreConfig): void {
  const copilotKit = inject(CopilotKit);
  const envInjector = inject(EnvironmentInjector);

  const forwardedPropsFor = (): Record<string, unknown> =>
    config.forwardedProps
      ? runInInjectionContext(envInjector, () => config.forwardedProps!())
      : {};

  const contextFor = (): readonly Context[] =>
    config.context
      ? runInInjectionContext(envInjector, () => config.context!())
      : [];

  const httpAgent = new AppHttpAgent(
    {
      agentId: config.agentId,
      url: config.url,
      threadId: randomUUID(),
    },
    {
      forwardedProps: forwardedPropsFor,
      context: contextFor,
      useServerMemory: config.useServerMemory,
    },
  );

  copilotKit.updateRuntime({
    selfManagedAgents: {
      ...copilotKit.agents(),
      [config.agentId]: httpAgent,
    },
  });

  copilotKit.core.subscribe({
    onToolExecutionEnd: ({ agentId }) => {
      if (agentId === config.agentId) {
        setTimeout(() => httpAgent.setMessages([...httpAgent.messages]));
      }
    },
  });

  if (config.toolLabels) {
    inject(ToolLabels).register(config.toolLabels);
  }

  for (const tool of config.frontendTools ?? []) {
    registerFrontendTool({
      ...tool,
      component: tool.component || ToolRow,
      agentId: config.agentId,
    });
  }

  const registeredFallback = copilotKit
    .toolCallRenderConfigs()
    .find((renderer) => renderer.name === '*');
  if (!registeredFallback) {
    registerRenderToolCall(toolRow);
  }

  for (const toolCall of config.toolCallRenderer ?? []) {
    registerRenderToolCall({ ...toolCall, agentId: config.agentId });
  }
}
