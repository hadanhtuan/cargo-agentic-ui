import { Agent } from '@mastra/core/agent';
import { Memory } from '@mastra/memory';

import { model } from '../config.js';
import { withTiers } from '../policy/tool-tiers.js';
import { diagnoseDelayTool } from '../tools/diagnose-delay.js';
import { getAtRiskOrdersTool } from '../tools/get-at-risk-orders.js';
import {
  expediteByAirTool,
  expediteShipmentTool,
  rescheduleOrderTool,
  splitShipmentTool,
} from '../tools/recovery-tools.js';
import { cargoAgentPrompt } from './cargo-agent.prompt.js';

export const CARGO_AGENT_ID = 'cargoAgent';

export const cargoAgent = new Agent({
  id: CARGO_AGENT_ID,
  name: 'Cargo Copilot',
  instructions: cargoAgentPrompt,
  model,
  tools: withTiers({
    getAtRiskOrders: getAtRiskOrdersTool,
    diagnoseDelay: diagnoseDelayTool,
    splitShipment: splitShipmentTool,
    expediteByAir: expediteByAirTool,
    expediteShipment: expediteShipmentTool,
    rescheduleOrder: rescheduleOrderTool,
  }),
  memory: new Memory(),
});
