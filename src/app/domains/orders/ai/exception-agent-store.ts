import { type Context } from '@ag-ui/core';
import { inject } from '@angular/core';
import { injectAgentStore } from '@copilotkit/angular';

import { messageWidget } from '../../shared/ui-assistant/widgets/message-widget';
import { ConfigService } from '../../shared/util-common/config-service';
import { initAgentStore } from '../../shared/util-copilotkit/init-agent-store';
import { type ToolLabel } from '../../shared/util-copilotkit/tool-labels';
import { OrderStore } from '../data/order-store';
import { diagnosisCard } from './renderers/diagnosis-card';
import { recoveryResultCards } from './renderers/recovery-result-card';
import {
  clearOrderFilterTool,
  filterOrdersTool,
} from './tools/filter-orders.tool';
import { focusOrderTool } from './tools/focus-order.tool';
import { updateOrderRowTool } from './tools/update-order-row.tool';
import { emailDraftWidget } from './widgets/email-draft-widget';
import { impactWidget } from './widgets/impact-widget';
import { recoveryOptionsWidget } from './widgets/recovery-options-widget';
import { rootCauseWidget } from './widgets/root-cause-widget';

export const EXCEPTION_AGENT_ID = 'exceptionAgent';

export const DEMO_TODAY = '2026-11-16';

function orderIdOf(args: Record<string, unknown>): string {
  return typeof args['orderId'] === 'string' ? args['orderId'] : 'the order';
}

const TOOL_LABELS: Record<string, ToolLabel> = {
  getAtRiskOrders: (_, done) =>
    done ? 'Loaded orders at risk' : 'Loading orders at risk',
  filterOrders: (_, done) =>
    done ? 'Filtered the order table' : 'Filtering the order table',
  clearOrderFilter: (_, done) =>
    done ? 'Cleared the table filter' : 'Clearing the table filter',
  focusOrder: (args, done) =>
    done ? `Opened ${orderIdOf(args)}` : `Opening ${orderIdOf(args)}`,
  updateOrderRow: (args, done) =>
    done
      ? `Updated ${orderIdOf(args)} in the table`
      : `Updating ${orderIdOf(args)} in the table`,
};

function buildDeskContext(): Context[] {
  const store = inject(OrderStore);
  return [
    {
      description: 'Exception desk',
      value: JSON.stringify({
        today: DEMO_TODAY,
        tableFilter: store.filter()?.label ?? null,
        searchQuery: store.query() || null,
        visibleOrderIds: store.visibleOrders().map((order) => order.id),
        focusedOrderId: store.focusedId(),
      }),
    },
  ];
}

export function injectExceptionAgentStore() {
  initAgentStore({
    agentId: EXCEPTION_AGENT_ID,
    url: inject(ConfigService).agUiUrl,
    useServerMemory: true,
    context: buildDeskContext,
    frontendTools: [
      filterOrdersTool,
      clearOrderFilterTool,
      focusOrderTool,
      updateOrderRowTool,
      messageWidget,
      rootCauseWidget,
      impactWidget,
      recoveryOptionsWidget,
      emailDraftWidget,
    ],
    toolCallRenderer: [diagnosisCard, ...recoveryResultCards],
    toolLabels: TOOL_LABELS,
  });

  return injectAgentStore(EXCEPTION_AGENT_ID);
}
