# Payee before a transfer

Before the agent sends money, call `/payee`. If `decision` is not `proceed`, do not call `/transfer`.

`GET https://agentshield.live/payee?country=GB&number=00445790&name=Tesco%20PLC`

Price 0.05 USDC. A silent source is not charged. Tesco PLC is the company on the invoice, not a person.

Then `POST /watch` keeps that supplier watched for 30 days. A company number alone is `GET /register`.

## Vercel AI SDK

```js
import { tool } from "ai";
import { z } from "zod";
import { createAgentShield } from "agentshield-live";

const shield = createAgentShield({ maxUsdc: 0.05 });

export const payeeBeforeTransfer = tool({
  description: "Check the supplier before a transfer. Returns decision proceed or review.",
  inputSchema: z.object({
    country: z.string(),
    number: z.string(),
    name: z.string().optional(),
    iban: z.string().optional(),
  }),
  execute: (args) => shield.call("agentshield_payee", args),
});
```

## Coinbase AgentKit

No extra action is required. Give the agent the same tool. The HTTP call is `GET /payee` with `country`, `number` and the company name on the invoice. Pay the 402 with the wallet already configured for Base USDC. Do not send the transfer until `decision` is `proceed`.
