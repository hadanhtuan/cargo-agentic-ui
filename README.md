# Cargo

Cargo is a one-page demo of agentic UI. It follows the architecture of
[flights42](https://www.angulararchitects.io/en/blog/understanding-ag-ui-the-standard-for-agentic-user-interfaces/),
an Angular app that talks to a Mastra agent over AG-UI, and moves it to a
logistics setting: delayed sales orders (order-to-cash).

A customer-logistics planner opens the **exception desk** at 08:42 on a Monday.
Six orders are at risk. The Copilot sits in a docked panel on the right. It sees
the page, changes the page, and asks for approval before anything costs money.

## The demo in five steps

1. **Ask:** "Which key-account orders will miss their date?" The agent calls
   `getAtRiskOrders` on the server, then `filterOrders` in the browser. The
   table filters itself and shows a violet "set by Copilot" chip.
2. **Investigate SO-10482:** click the row button or the suggestion. The agent
   calls `focusOrder` (the row lights up), then `diagnoseDelay`. The diagnosis
   streams four sub-steps (track shipment, carrier events, stock, impact)
   through the AG-UI bridge.
3. **Read the answer:** the agent renders typed widgets in the chat: root cause
   with timeline, impact, and three recovery options.
4. **Choose and approve:** "Choose this" on the split shipment. The
   `splitShipment` tool **suspends** and the panel shows an approval card.
   Approve, and the agent calls `updateOrderRow`: the row, KPIs and carrier
   chart update and show "Updated by Copilot". Undo is on the result card.
5. **Tell the customer:** the agent drafts an email widget. You edit it and
   press Send. Nothing goes out until you do.

## Why this needs agentic UI

| Plain chatbot                       | Cargo                                                        |
| ----------------------------------- | ------------------------------------------------------------ |
| Answers in text next to the data    | Filters and highlights the real table (frontend tools)       |
| You copy the order id into the chat | The agent sees the filter, visible orders and focused order  |
| A wall of text for the diagnosis    | Typed widgets: root cause, impact, options                   |
| "Done!" with no control             | Tool suspends, approval card, resume; undo afterwards        |
| Long silent wait                    | Step-by-step progress streamed from inside the server tool   |

## Architecture

```
Angular 21 (signals, @ngrx/signals)          Mastra AI server (port 3001)
┌──────────────────────────────┐            ┌──────────────────────────────┐
│ Exception desk (feature)     │            │ exceptionAgent               │
│ Copilot panel (docked)       │  AG-UI     │  getAtRiskOrders             │
│ @copilotkit/angular headless ├──HTTP/SSE──┤  diagnoseDelay ── bridge ──► │
│  frontend tools, widgets,    │            │  splitShipment   (suspend)   │
│  tool-call renderers         │  REST      │  expediteShipment(suspend)   │
│ OrderStore ◄─────────────────┼────────────┤  rescheduleOrder (suspend)   │
└──────────────────────────────┘ /orders    └──────────────────────────────┘
```

- `libs/ag-ui-server`: `ExtendedMastraAgent` turns the Mastra stream into AG-UI
  events, maps tool suspension to AG-UI interrupts and resumes them. The
  `step-bridge` lets a server tool publish its own steps and inner tool calls.
- `src/app/domains/shared/util-copilotkit`: `initAgentStore` registers the
  agent, frontend tools and renderers; `AppHttpAgent` sends page context with
  every run.
- `src/app/domains/orders/ai`: browser tools (`filterOrders`,
  `clearOrderFilter`, `focusOrder`, `updateOrderRow`), widgets
  (`rootCauseWidget`, `impactWidget`, `recoveryOptionsWidget`,
  `emailDraftWidget`) and renderers for server tool calls.
- `src/app/domains/shared/ui-assistant`: the docked Copilot panel, message list
  and approval card.

| Kind of tool             | Runs in | Examples                                    |
| ------------------------ | ------- | ------------------------------------------- |
| Data tool                | server  | `getAtRiskOrders`, `diagnoseDelay`          |
| Action with approval     | server  | `splitShipment`, `expediteShipment`, `rescheduleOrder` |
| Frontend tool            | browser | `filterOrders`, `focusOrder`, `updateOrderRow` |
| Widget (ends the turn)   | browser | `messageWidget`, `recoveryOptionsWidget`, `emailDraftWidget` |

## Run it

Requirements: Node 22, an API key for the model in
`ai-server/src/mastra/config.ts` (default `openai/gpt-5.4-mini`).

```bash
npm install
cp .env.example .env    # add OPENAI_API_KEY, or GOOGLE_GENERATIVE_AI_API_KEY
npm run ai-server       # Mastra on http://localhost:3001, Studio included
npm start               # Angular on http://localhost:4200
```

To use Gemini, set `model` in `ai-server/src/mastra/config.ts` to a Google
model such as `google/gemini-3.5-flash-lite`.

All data is in memory and seeded from `ai-server/src/mastra/data/orders-data.ts`.
Restart the AI server to reset recoveries and sent emails. "Today" is fixed to
Mon, Nov 16, 2026, so the dates in the story always line up.

## Scripts

| Script                     | What it does                          |
| -------------------------- | ------------------------------------- |
| `npm start`                | Angular dev server                    |
| `npm run ai-server`        | Mastra dev server with Studio         |
| `npm run build`            | Production build of the Angular app   |
| `npm run lint -- --fix`    | ESLint, Sheriff module rules, imports |
| `npm run typecheck:server` | TypeScript check of server and libs   |
