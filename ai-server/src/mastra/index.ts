import { registerCopilotKit } from '@internal/ag-ui-server';
import { Mastra } from '@mastra/core/mastra';
import { registerApiRoute } from '@mastra/core/server';
import { LibSQLStore } from '@mastra/libsql';
import { PinoLogger } from '@mastra/loggers';
import {
  DefaultExporter,
  Observability,
  SensitiveDataFilter,
} from '@mastra/observability';

import { CARGO_AGENT_ID, cargoAgent } from './agents/cargo-agent.js';
import { recordToolEvent } from './policy/audit-log.js';
import { listAuditHandler } from './routes/audit-route.js';
import {
  getOrderHandler,
  listOrdersHandler,
  sendEmailHandler,
  undoRecoveryHandler,
} from './routes/orders-route.js';

export const mastra = new Mastra({
  agents: { cargoAgent },
  storage: new LibSQLStore({
    id: 'cargo-storage',
    url: 'file:./cargo.db',
  }),
  logger: new PinoLogger({
    name: 'Cargo',
    level: 'info',
  }),
  observability: new Observability({
    configs: {
      default: {
        serviceName: 'cargo',
        exporters: [new DefaultExporter({ strategy: 'realtime' })],
        spanOutputProcessors: [new SensitiveDataFilter()],
      },
    },
  }),
  server: {
    port: 3001,
    host: 'localhost',
    cors: {
      origin: '*',
      allowHeaders: ['Content-Type', 'Authorization'],
      allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    },
    apiRoutes: [
      registerCopilotKit({
        path: '/copilotkit',
        agentId: CARGO_AGENT_ID,
        onToolEvent: recordToolEvent,
      }),
      registerApiRoute('/orders', {
        method: 'GET',
        handler: listOrdersHandler,
      }),
      registerApiRoute('/orders/:orderId', {
        method: 'GET',
        handler: getOrderHandler,
      }),
      registerApiRoute('/orders/:orderId/undo', {
        method: 'POST',
        handler: undoRecoveryHandler,
      }),
      registerApiRoute('/orders/:orderId/emails', {
        method: 'POST',
        handler: sendEmailHandler,
      }),
      registerApiRoute('/audit', {
        method: 'GET',
        handler: listAuditHandler,
      }),
    ],
  },
});
