import { Agent } from '@mastra/core/agent';
import { Memory } from '@mastra/memory';

import { model } from '../config.js';
import { diagnoseDelayTool } from '../tools/diagnose-delay.js';
import { getAtRiskOrdersTool } from '../tools/get-at-risk-orders.js';
import {
  expediteShipmentTool,
  rescheduleOrderTool,
  splitShipmentTool,
} from '../tools/recovery-tools.js';
import { exceptionAgentPrompt } from './exception-agent.prompt.js';

export const exceptionAgent = new Agent({
  id: 'exceptionAgent',
  name: 'Cargo Exception Copilot',
  instructions: exceptionAgentPrompt,
  model,
  tools: {
    getAtRiskOrders: getAtRiskOrdersTool,
    diagnoseDelay: diagnoseDelayTool,
    splitShipment: splitShipmentTool,
    expediteShipment: expediteShipmentTool,
    rescheduleOrder: rescheduleOrderTool,
  },
  memory: new Memory(),
});
