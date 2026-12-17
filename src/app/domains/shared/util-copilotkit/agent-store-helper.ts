import { buildResumeArray, randomUUID } from '@ag-ui/client';
import { type Interrupt } from '@ag-ui/core';
import { type Signal } from '@angular/core';
import { type AgentStore, CopilotKit, type Message } from '@copilotkit/angular';

import { AppHttpAgent } from './app-http-agent';

export function getAgentMessages(
  store: Signal<AgentStore>,
  agentId: string,
): Message[] {
  return store()
    .messages()
    .filter(
      (message) => message.role !== 'developer' && message.role !== 'system',
    )
    .map((message) => ({ ...message, agentId }) as unknown as Message);
}

export function getPendingInterrupts(store: Signal<AgentStore>): Interrupt[] {
  store().isRunning();
  store().messages();
  return store().agent.pendingInterrupts ?? [];
}

export async function sendMessage(
  copilotKit: CopilotKit,
  store: Signal<AgentStore>,
  content: string,
): Promise<void> {
  const agent = store().agent;
  agent.addMessage({ id: randomUUID(), role: 'user', content });
  await copilotKit.core.runAgent({ agent });
}

export type InterruptResponses = Parameters<typeof buildResumeArray>[1];

export async function resumeInterrupt(
  copilotKit: CopilotKit,
  store: Signal<AgentStore>,
  responses: InterruptResponses,
): Promise<void> {
  const agent = store().agent;
  const interrupts = agent.pendingInterrupts ?? [];
  await copilotKit.core.runAgent({
    agent,
    resume: buildResumeArray(interrupts, responses),
  });
}

export function stop(store: Signal<AgentStore>): void {
  store().agent.abortRun();
}

export function reset(store: Signal<AgentStore>): void {
  const agent = store().agent;
  agent.abortRun();
  agent.messages = [];
  agent.setState({});
  agent.pendingInterrupts = [];
  agent.threadId = randomUUID();
  if (agent instanceof AppHttpAgent) {
    agent.clearSentHistory();
  }
}
