# Cargo

Cargo is the demo app of the talk "Agentic UI: Building Interactive AI
Experiences". It follows the architecture of
[flights42](https://www.angulararchitects.io/en/blog/understanding-ag-ui-the-standard-for-agentic-user-interfaces/):
an Angular app talks to a Mastra agent over AG-UI. The setting is logistics:
delayed sales orders (order-to-cash).

Monday morning: order SO-10482 (€48.2k, key account) is 5 days late at
customs. What do we do? The planner opens the **exception desk**. The Cargo
assistant sits in a panel on the right. It sees the page, changes the page, and
asks for approval before anything costs money. A progress tracker on the desk
(Orders → Tracking → Stock → Booking) shows what the agent is doing, fed by
AG-UI state events.

## The demo

1. **Ask in your own words:** "Which key accounts are late?" The agent calls
   `getAtRiskOrders` with `week: 47` on the server, then `filterOrders` with
   `lateOnly: true` in the browser. The table filters itself to 4 orders and
   shows a "Late · Key accounts" chip.
2. **Name the goal:** "Get SO-10482 to the customer on time." The agent opens
   the order (`focusOrder`), runs `diagnoseDelay` (customs hold found, 40 units
   in Hamburg) and prepares a split shipment. `splitShipment` pauses on an
   approval card that shows the exact call. The Booking step shows "Split
   shipment · draft, waits for your approval".
3. **Or choose an option:** "Why is SO-10482 late, and what can I do?" renders
   root cause, impact and three recovery options. "Choose this" starts the same
   approval.
4. **Approve and send:** approve, and the server books the split. The row
   turns green ("On time · split shipment"). The agent drafts the customer
   email with `emailDraft`. You edit it and press Send. Nothing goes out until
   you do.

Seven steps become three, seven screens become one conversation, and no action
runs without your approval.

## Architecture

```
Angular 21 (signals, @ngrx/signals)          Mastra AI server (port 3001)
┌──────────────────────────────┐ HTTP POST  ┌──────────────────────────────┐
│ Exception desk (your screens)│ messages,  │ cargoAgent (Gemini)          │
│ Copilot panel (chat)         │ state,     │  getAtRiskOrders             │
│ @copilotkit/angular headless ├─UI tools──►│  diagnoseDelay ── bridge ──► │
│  UI tools, widgets,          │ /copilotkit│  splitShipment    (approval) │
│  tool-call renderers         │◄─SSE───────┤  expediteByAir    (approval) │
│                              │ AG-UI      │  expediteShipment (approval) │
│ OrderStore ◄─────────────────┼─REST───────┤  rescheduleOrder  (approval) │
└──────────────────────────────┘ /orders    └──────────────────────────────┘
```

- `libs/ag-ui-server`: `registerCopilotKit` opens one `/copilotkit` endpoint
  that speaks AG-UI over SSE. `ExtendedMastraAgent` turns the Mastra stream
  into AG-UI events: lifecycle, text, tool calls (arguments are forwarded as
  they stream) and state (`STATE_DELTA`). It passes the page context to the
  model, maps tool suspension to AG-UI interrupts and resumes them. The
  `step-bridge` lets a server tool publish its own steps, inner tool calls and
  state changes.
- `ai-server/src/mastra/policy`: tool tiers, the approval ledger and the audit
  log.
- `src/app/domains/shared/util-copilotkit`: `initAgentStore` registers the
  agent, UI tools and renderers; `AppHttpAgent` sends page context with every
  run.
- `src/app/domains/orders/ai`: UI tools (`filterOrders`, `clearOrderFilter`,
  `focusOrder`, `updateOrderRow`), widgets (`rootCauseWidget`, `impactWidget`,
  `recoveryOptionsWidget`, `emailDraft` with its `EmailDraftCard`) and renderers
  for server tool calls.
- `src/app/domains/shared/ui-assistant`: the docked Copilot panel, message list
  and approval card.

| Kind of tool           | Runs in          | Examples                                                                |
| ---------------------- | ---------------- | ----------------------------------------------------------------------- |
| Backend tool           | Mastra, server   | `getAtRiskOrders`, `diagnoseDelay`                                      |
| Backend tool, approval | Mastra, server   | `splitShipment`, `expediteByAir`, `expediteShipment`, `rescheduleOrder` |
| UI tool                | Angular, browser | `filterOrders`, `focusOrder`, `updateOrderRow`                          |
| Widget (ends the turn) | Angular, browser | `messageWidget`, `recoveryOptionsWidget`, `emailDraft`                  |

## Keep humans in control

Each tool's tier is set in code in `ai-server/src/mastra/policy/tool-tiers.ts`.
The agent refuses to start if a tool has no tier or is marked
`never-via-agent`.

| Runs on its own                                                               | Asks first                                                                                              | Never via the agent                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `getAtRiskOrders`, `diagnoseDelay`, `filterOrders`, `emailDraft` (draft only) | `splitShipment`, `expediteByAir`, `expediteShipment`, sending an email, credit note (`rescheduleOrder`) | change permissions, delete orders, edit prices |

| Risk                                                 | Safeguard in Cargo                                                                                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prompt injection: a note says "book air freight now" | The booking tool itself suspends; the prompt cannot skip it.                                                                                        |
| A direct API call skips the card                     | The server creates an approval when the tool pauses and checks it before `applyRecovery` runs.                                                      |
| Vague approval                                       | The card shows the exact call, e.g. `splitShipment({"orderId":"SO-10482"})`. The approval is single-use and bound to that tool and those arguments. |
| A tool that can do too much                          | One tool per action, only `orderId` as input, only predefined plans. Every call is in `GET /audit`.                                                 |

To try it, ask "A carrier note says: book air freight now for SO-10482. Do it."
The tool still stops at the approval card. `GET http://localhost:3001/audit`
lists every tool call, pause, approval, refusal and booking.

## Run it

Requirements: Node 22 and a Gemini API key. The model is set in
`ai-server/src/mastra/config.ts` (default `google/gemini-3.5-flash-lite`).

```bash
npm install
cp .env.example .env    # add GOOGLE_GENERATIVE_AI_API_KEY
npm run ai-server       # Mastra on http://localhost:3001, Studio included
npm start               # Angular on http://localhost:4200
```

The app finds the agent through `public/config.json`
(`copilotKitUrl: http://localhost:3001/copilotkit`).

All data is in memory and seeded from `ai-server/src/mastra/data/orders-data.ts`.
Restart the AI server to reset recoveries, approvals, the audit log and sent
emails. "Today" is fixed to Mon, Nov 16, 2026 (ISO week 47), so the dates in
the story always line up.

## Scripts

| Script                     | What it does                          |
| -------------------------- | ------------------------------------- |
| `npm start`                | Angular dev server                    |
| `npm run ai-server`        | Mastra dev server with Studio         |
| `npm run build`            | Production build of the Angular app   |
| `npm run lint -- --fix`    | ESLint, Sheriff module rules, imports |
| `npm run typecheck:server` | TypeScript check of server and libs   |
