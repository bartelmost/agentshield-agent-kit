import { createAgentShield } from "agentshield-live";
import { readFileSync } from "node:fs";

const shield = createAgentShield({ maxUsdc: 0.07 });
const xml = readFileSync("invoice.xml", "utf8");
const out = await shield.call("agentshield_einvoice_check", { xml });
console.log(out.verdict, out.reasons);
