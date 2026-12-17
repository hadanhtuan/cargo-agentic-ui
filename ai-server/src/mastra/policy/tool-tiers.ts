export type ToolTier = 'runs-on-its-own' | 'asks-first' | 'never-via-agent';

export const TOOL_TIERS = {
  getAtRiskOrders: 'runs-on-its-own',
  diagnoseDelay: 'runs-on-its-own',
  splitShipment: 'asks-first',
  expediteByAir: 'asks-first',
  expediteShipment: 'asks-first',
  rescheduleOrder: 'asks-first',
  changePermissions: 'never-via-agent',
  deleteOrder: 'never-via-agent',
  editPrice: 'never-via-agent',
} as const satisfies Record<string, ToolTier>;

export type TieredToolId = keyof typeof TOOL_TIERS;

export type AsksFirstToolId = {
  [Id in TieredToolId]: (typeof TOOL_TIERS)[Id] extends 'asks-first'
    ? Id
    : never;
}[TieredToolId];

export function tierOf(toolId: string): ToolTier | undefined {
  return (TOOL_TIERS as Record<string, ToolTier>)[toolId];
}

export function withTiers<Tools extends Record<string, unknown>>(
  tools: Tools,
): Tools {
  for (const toolId of Object.keys(tools)) {
    const tier = tierOf(toolId);
    if (!tier) {
      throw new Error(`Tool ${toolId} has no tier. Add it to TOOL_TIERS.`);
    }
    if (tier === 'never-via-agent') {
      throw new Error(`Tool ${toolId} must never be given to the agent.`);
    }
  }
  return tools;
}
