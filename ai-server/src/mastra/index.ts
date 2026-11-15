import { Mastra } from '@mastra/core/mastra';
import { registerApiRoute } from '@mastra/core/server';
import { LibSQLStore } from '@mastra/libsql';
import { PinoLogger } from '@mastra/loggers';
import {
  DefaultExporter,
  Observability,
  SensitiveDataFilter,
} from '@mastra/observability';

import { exceptionAgent } from './agents/exception-agent.js';
import { agUiRouteHandler } from './routes/ag-ui-route.js';
import {
  getOrderHandler,
  listOrdersHandler,
  sendEmailHandler,
  undoRecoveryHandler,
} from './routes/orders-route.js';

export const mastra = new Mastra({
  agents: { exceptionAgent },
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
      registerApiRoute('/ag-ui/:agentId', {
        method: 'POST',
        handler: agUiRouteHandler,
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
    ],
  },
});
