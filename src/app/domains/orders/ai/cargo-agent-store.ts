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
import { emailDraftTool } from './widgets/email-draft-card';
import { impactWidget } from './widgets/impact-widget';
import { recoveryOptionsWidget } from './widgets/recovery-options-widget';
import { rootCauseWidget } from './widgets/root-cause-widget';

export const CARGO_AGENT_ID = 'cargoAgent';

export const DEMO_TODAY = '2026-11-16';

export const DEMO_WEEK = 47;

function orderIdOf(args: Record<string, unknown>): string {
  return typeof args['orderId'] === 'string' ? args['orderId'] : 'the order';
}

function weekOf(args: Record<string, unknown>): string {
  return typeof args['week'] === 'number'
    ? `week ${args['week']}`
    : 'this week';
}

const bookingDraft: ToolLabel = (_, done) =>
  done ? 'Prepared the booking draft' : 'Preparing the booking draft';

const showDiagnosis: ToolLabel = () => 'Showing what I found';

const TOOL_LABELS: Record<string, ToolLabel> = {
  getAtRiskOrders: (args, done) =>
    done
      ? `Checked late orders · ${weekOf(args)}`
      : `Checking late orders · ${weekOf(args)}`,
  diagnoseDelay: (args, done) =>
    done ? `Checked ${orderIdOf(args)}` : `Checking ${orderIdOf(args)}`,
  trackShipment: () => 'Tracking the shipment',
  getCarrierEvents: () => 'Reading the carrier events',
  checkStock: () => 'Checking other warehouses',
  estimateImpact: () => 'Estimating the customer impact',
  splitShipment: bookingDraft,
  expediteByAir: bookingDraft,
  expediteShipment: bookingDraft,
  rescheduleOrder: bookingDraft,
  messageWidget: () => 'Writing the answer',
  rootCauseWidget: showDiagnosis,
  impactWidget: showDiagnosis,
  recoveryOptionsWidget: showDiagnosis,
  emailDraft: () => 'Drafting the email',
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
        week: DEMO_WEEK,
        tableFilter: store.filter()?.label ?? null,
        searchQuery: store.query() || null,
        visibleOrderIds: store.visibleOrders().map((order) => order.id),
        focusedOrderId: store.focusedId(),
      }),
    },
  ];
}

export function injectCargoAgentStore() {
  initAgentStore({
    agentId: CARGO_AGENT_ID,
    url: inject(ConfigService).copilotKitUrl,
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
      emailDraftTool,
    ],
    toolCallRenderer: [diagnosisCard, ...recoveryResultCards],
    toolLabels: TOOL_LABELS,
  });

  return injectAgentStore(CARGO_AGENT_ID);
}
