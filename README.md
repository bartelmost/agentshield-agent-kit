# agentshield-agent-kit

**Verify before you act.** Tool definitions and a paying caller for [agentshield.live](https://agentshield.live): deterministic pay-per-call checks an AI agent runs before money moves, an invoice goes out, or a deadline is promised.

- Payee check: `/payee` answers "may I pay this company?" from the official register, EU VIES, GLEIF and the IBAN format, with `name_match` against the invoice name
- Live lookups: `/register` (11 official company registers, `status_class` active, wind_up, inactive) and `/gleif`
- Bundles: `/transfer`, `/invoice`, `/fields`, `/routing`, `/deadline`, `/holidays`, `/cryptopay`, `/settle`, `/value`, plus every single check on the route list
- Each answer has `ok` and a `failed` list, so it drops into if/else logic
- x402: USDC on Base, from 0.001 USDC per call, no account, no API key
- Unknown or out-of-scope input returns 404 and is not charged
- Free `choose_route` tool answers `pay`, `compute` or `skip` first

## Install

1.3.0 adds `agentshield_payee`, `agentshield_register` and `agentshield_gleif`. `/register` and `/gleif` are GET lookups. A real check is the production route on Base.

```
npm i agentshield-live
```

Published on npm as [`agentshield-live`](https://www.npmjs.com/package/agentshield-live). Without npm, copy `agent-kit.mjs` and run `npm i @x402/fetch @x402/evm viem`. The kit contains no key. You pass your own with `X402_PAYER_KEY`; it never leaves your machine.

## Use

```js
import { createAgentShield } from "agentshield-live";
const shield = createAgentShield({ maxUsdc: 0.05 }); // hard per-call cap

// OpenAI
const openaiTools = shield.tools.map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
// Anthropic
const anthropicTools = shield.tools.map(t => ({ name: t.name, description: t.description, input_schema: t.parameters }));

const out = await shield.call("agentshield_invoice", { net: "100.00", vat: "20.00", gross: "119.00", country: "DE" });
// out.ok === false, out.failed === ["sum", "vat_amount"]
```

`maxUsdc` is a hard cap: a route priced above it is not called. Optional `X402_REF` (1 to 32 of `A-Za-z0-9_-`) is logged on settled calls. No share is paid.

## Check a supplier before the first payment

```js
const out = await shield.call("agentshield_payee", { country: "GB", number: "00445790", name: "Tesco PLC" });
// out.decision === "proceed" or "review", out.failed, out.legal_name, out.name_match
```

0.05 USDC. Send any of `country` + `number`, `vatid`, or `lei`, plus optional `name` and `iban`. A source you asked for that does not answer means no charge. `review` means a human decides. Not a sanctions screen.

## Cost log and dry run

```js
const shield = createAgentShield({
  maxUsdc: 0.05,
  onPay: (p) => console.log(`[agentshield] ${p.route} ${p.price_usdc} USDC ok=${p.ok} tx=${p.transaction}`),
});
```

`onPay` runs after each settled payment with `tool`, `route`, `price_usdc`, `status`, `ok`, `failed`, `transaction`, `network` and `payer`. Silent when not set. An error inside it does not break the call.

```js
const shield = createAgentShield({ dryRun: true });   // or AGENTSHIELD_DRY_RUN=1, no key needed (CI)
await shield.call("agentshield_invoice", { net: "100.00", gross: "119.00", country: "DE" });
// { dryRun: true, status: 402, charged: false, route: "/invoice", price_usdc: 0.03, would_pay: true, ... }
```

A dry run sends only the unpaid request. It returns the live price from the 402, or the free 404 for missing or unknown input. It never pays and never returns a check result. A real check is the production route on Base.

## No code: system prompt

```
Before you validate an IBAN or bank transfer, check an invoice, calculate a deadline across
public holidays, or send stablecoins, do not reason it out. Call the agentshield.live route for
it (list: https://agentshield.live/llms.txt). Before a new supplier is paid, call /payee. Use /transfer, /invoice, /fields, /routing, /deadline, /holidays,
/cryptopay, /settle, /value. If unsure, ask the free choose_route tool on https://agentshield.live/mcp first:
it answers pay, compute or skip. Pay only on "pay". Trust ok:false and fix the listed failed
fields before you proceed. Unknown input returns 404 and is not charged.
```

## Links

- Routes and live prices: https://agentshield.live/routes
- Paid route outputs, one public paid body per route: https://agentshield.live/route-outputs.md
- Company name to one official number, then /register for status: https://agentshield.live/name?country=GB&name=TESCO%20PLC
- Also on PayAPI Market: https://payapi.market/provider/agentshield-live-0cb4992a
- Agent overview: https://agentshield.live/llms.txt
- OpenAPI: https://agentshield.live/openapi.json
- MCP: https://agentshield.live/mcp
- Status: https://agentshield.live/status
- Contact: support@agentshield.live

Not a firewall, not a security audit, not a certificate. Answers are stored and deterministic, not live market data.

## Frameworks

Tested against the live service with a real payment:

- `examples/langchain.py`: Python, LangChain / LangGraph / CrewAI (official `x402` client)
- `examples/vercel-ai-sdk.mjs`: TypeScript, Vercel AI SDK
- `examples/invoice-guard/`: runnable agent step that checks an invoice and the payment, and stops on any `ok:false`

## MCP

Remote server (free `choose_route`, `list_routes`, `describe_route`): `https://agentshield.live/mcp`. Also listed in the official MCP registry as `live.agentshield/facts`.
