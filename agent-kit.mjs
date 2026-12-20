// agentshield.live agent kit. Drop-in tool definitions plus a caller that pays with YOUR key.
// Needs: npm i @x402/fetch @x402/evm viem. This file contains no key. Node 20+.
import { privateKeyToAccount } from "viem/accounts";
import { wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";

const BASE = "https://agentshield.live";

const q = (props, required) => ({ type: "object", properties: props, required, additionalProperties: false });
const s = (description) => ({ type: "string", description });

// OpenAI-style function definitions. Works as-is for OpenAI, and maps 1:1 to Anthropic input_schema and LangChain tools.
export const tools = [
  { name: "agentshield_transfer", route: "/transfer", description: "Check a bank transfer before money moves: IBAN, BIC, amount, SEPA scope, remittance text, name. Returns ok and failed fields.",
    parameters: q({ iban: s("Beneficiary IBAN"), bic: s("Optional BIC"), amount: s("Optional decimal amount"), currency: s("Optional currency code"), reference: s("Optional remittance text"), name: s("Optional beneficiary name"), cid: s("Optional German SEPA creditor id") }, ["iban"]) },
  { name: "agentshield_invoice", route: "/invoice", description: "Check an invoice before sending or paying: net + VAT = gross, VAT rate, IBAN, VAT id, date, number. Optional registry=1 asks EU VIES. Returns ok and failed fields.",
    parameters: q({ net: s("Net amount"), vat: s("VAT amount"), gross: s("Gross amount"), rate: s("Optional VAT percent"), country: s("Seller country code"), currency: s("Currency code"), iban: s("Optional IBAN"), vatid: s("Optional VAT id"), date: s("Optional YYYY-MM-DD"), number: s("Optional invoice number"), registry: s("Set to 1 to also ask EU VIES for the VAT id") }, ["net", "gross"]) },
  { name: "agentshield_deadline", route: "/deadline", description: "Add or subtract business days, skipping weekends and public holidays of a country or region.",
    parameters: q({ date: s("Start date YYYY-MM-DD, not counted"), days: s("Non-zero business-day count"), country: s("Two-letter country code"), region: s("Optional region such as BY") }, ["date", "days", "country"]) },
  { name: "agentshield_holidays", route: "/holidays", description: "All statutory public holidays of a year for a country, optionally one region.",
    parameters: q({ country: s("Two-letter country code"), year: s("Year"), region: s("Optional region") }, ["country", "year"]) },
  { name: "agentshield_cryptopay", route: "/cryptopay", description: "Check an EVM stablecoin transfer: recipient checksum, token contract on that chain.",
    parameters: q({ to: s("Recipient 0x address"), chain: s("Chain id or name"), token: s("Optional USDC, USDT or contract address") }, ["to", "chain"]) },
  { name: "agentshield_fields", route: "/fields", description: "Check required Peppol invoice fields before sending. Not arithmetic. Returns ok and the missing fields.",
    parameters: q({ profile: s("peppol"), number: s("Optional invoice number"), date: s("Optional YYYY-MM-DD"), seller: s("Optional seller name"), buyer: s("Optional buyer name") }, ["profile"]) },
  { name: "agentshield_routing", route: "/routing", description: "Check a German BLZ, Swiss IID, or Banxico SPEI clave before money moves. Not a SWIFT BIC lookup.",
    parameters: q({ system: s("blz, iid, or spei"), code: s("The clearing code") }, ["system", "code"]) },
  { name: "agentshield_endpoint", route: "/endpoint", description: "Check a Peppol buyer endpoint before an invoice is sent. Returns whether the OpenPeppol Directory lists the participant and the BIS Billing 3.0 invoice type. Not an SMP lookup. A bad id or a silent directory is not charged.",
    parameters: q({ participant: s("ISO 6523 id such as 0208:0848934496") }, ["participant"]) },
  { name: "agentshield_quote", route: "/quote", description: "Check a quoted conversion before accepting a payment promise or sending the converted amount. Returns ok, failed, verified, not_verified, the ECB reference rate, source and as_of. A bad code or a silent source is not charged. Not a live trading price.",
    parameters: q({ from: s("Three-letter currency of the amount"), to: s("Three-letter currency of the quoted amount"), amount: s("Positive amount in from"), quoted: s("Promised counter-amount in to"), date: s("Optional YYYY-MM-DD"), tolerance_bps: s("Optional basis points, 1 to 500. Default 100.") }, ["from", "to", "amount", "quoted"]) },
  { name: "agentshield_settle", route: "/settle", description: "Check when a TARGET, Fedwire, or CHAPS payment can arrive. Not a bank cutoff.",
    parameters: q({ system: s("TARGET, Fedwire, or CHAPS"), date: s("YYYY-MM-DD") }, ["system", "date"]) },
  { name: "agentshield_value", route: "/value", description: "Check a Lynx, ACSS, Real-Time Rail, SIC, or euroSIC value date. TARGET, Fedwire, and CHAPS are settle.",
    parameters: q({ system: s("Lynx, ACSS, RTR, SIC, or euroSIC"), date: s("YYYY-MM-DD") }, ["system", "date"]) },
  { name: "agentshield_payee", route: "/payee", description: "Check a company before it is treated as the payee: official register status, EU VIES, GLEIF and IBAN format, plus name_match against the invoice name. Returns decision proceed or review and failed checks. A silent source is not charged. Not a sanctions screen.",
    parameters: q({ country: s("Register country for number: NO, CZ, FI, FR, GB, IE, SE, CH, NZ, CA, US"), number: s("Company number in that register's shape"), name: s("Optional company name as written on the invoice"), vatid: s("Optional EU VAT id with prefix"), lei: s("Optional 20-character LEI"), iban: s("Optional beneficiary IBAN"), amount: s("Optional decimal amount"), currency: s("Optional currency code"), reference: s("Optional remittance text") }, []) },
  { name: "agentshield_register", route: "/register", method: "GET", description: "Official company register name and status for a company number: NO, CZ, FI, FR, GB, IE, SE, CH, NZ, CA federal, PL KRS, DK CVR, EE, US EDGAR. PL is the 10-digit KRS, not REGON. DK and EE are 8 digits. Returns legal_name, entity_status, status_class (active, wind_up, inactive, unknown, not_found) and next. A bad check digit or a silent register is not charged.",
    parameters: q({ country: s("Two-letter register country"), number: s("Company number in that register's shape") }, ["country", "number"]) },
  { name: "agentshield_gleif", route: "/gleif", method: "GET", description: "Live GLEIF record for an LEI: legal name, entity status, and jurisdiction (seat). Not a parent, subsidiary, or group hierarchy. 0.01 USDC. If GLEIF does not answer, the call is not charged.",
    parameters: q({ code: s("20-character LEI with a valid checksum") }, ["code"]) },
  { name: "agentshield_payee_batch", route: "/payee/batch", description: "Vet up to 10 suppliers in one call (supplier onboarding). Each row is a /payee check; returns proceed or review per row. 0.35 USDC. Not a sanctions screen.",
    parameters: { type: "object", properties: { rows: { type: "array", maxItems: 10, items: { type: "object" }, description: "Objects with country+number, vatid or lei, plus optional name, iban, ref" } }, required: ["rows"], additionalProperties: false } },
  { name: "agentshield_preflight", route: "/preflight", description: "Check an x402 402 challenge before you sign it. Returns OK_TO_PAY, REVIEW, or DO_NOT_PAY. 0.01 USDC. Does not sign. A clear address is not a clearance. Not legal advice.",
    parameters: q({ challenge: { type: "object", description: "x402 v1 or v2 payment-required object" }, policy: { type: "object", description: "Optional max_amount_usdc, max_timeout_seconds, allowed_networks, allowed_pay_to" } }, ["challenge"]) },
  { name: "agentshield_sanctions_address", route: "/sanctions-address", method: "GET", description: "Exact OFAC SDN digital-currency address match, the same list as /preflight. Returns LISTED or NO_MATCH. 0.004 USDC. A clear result is not a clearance and not legal advice.",
    parameters: q({ address: s("Crypto address as written. An ETH address may include 0x.") }, ["address"]) },
  { name: "agentshield_deniedparty", route: "/deniedparty", method: "GET", description: "Exact normalized match on the US Consolidated Screening List. Returns LISTED or NO_MATCH. 0.004 USDC. A clear result is not a clearance and not legal advice. The queried name is not stored.",
    parameters: q({ name: s("Party name. Matched exactly after normalization.") }, ["name"]) },
  { name: "agentshield_sanctions", route: "/sanctions", method: "GET", description: "Exact normalized match on OFAC SDN, the UN Security Council list, and the UK Sanctions List. Returns LISTED or NO_MATCH. 0.018 USDC. Not a fuzzy search. A clear result is not a clearance and not legal advice. The queried name is not stored.",
    parameters: q({ name: s("Person or company name. Matched exactly after normalization.") }, ["name"]) },
  { name: "agentshield_watch", route: "/watch", description: "Monitor one supplier for 30 days with a weekly recheck. Same inputs as agentshield_payee. Returns a secret watch_id; read changes free at GET /watch?id=.",
    parameters: q({ country: s("Register country"), number: s("Company number"), name: s("Optional name"), vatid: s("Optional EU VAT id"), lei: s("Optional LEI"), iban: s("Optional IBAN") }, []) },
  { name: "agentshield_xrechnung", route: "/xrechnung", description: "XRechnung 3.0.2 rule check with KoSIT 1.6.3. Returns valid, syntax, scenario, and rule ids. 0.04 USDC. A valid result is not tax advice. The file is not stored.",
    parameters: q({ xml: s("XRechnung UBL or CII XML.") }, ["xml"]) },
  { name: "agentshield_zugferd", route: "/zugferd", description: "Factur-X or ZUGFeRD PDF check. Returns profile, en16931_compliant, and whether gross amount, IBAN, and invoice number match the visible text. 0.05 USDC. MINIMUM and BASIC WL are not EN 16931 e-invoices. The file is not stored.",
    parameters: q({ pdf_base64: s("PDF bytes as base64.") }, ["pdf_base64"]) },
  { name: "agentshield_einvoice_check", route: "/einvoice-check", description: "One e-invoice bundle. Returns verdict PROCEED, REVIEW, or REJECT. 0.07 USDC. Send xml or pdf_base64. Not tax advice. The file is not stored.",
    parameters: q({ xml: s("XRechnung XML. Optional if pdf_base64 is set."), pdf_base64: s("ZUGFeRD or Factur-X PDF as base64. Optional if xml is set.") }, []) },
  { name: "agentshield_einvoice_convert", route: "/einvoice-convert", description: "Read a PDF or a scan and build an XRechnung or ZUGFeRD file when every required field is visible. 0.18 USDC. A text PDF stays local. A scan goes to OpenRouter. Missing fields are incomplete and no file. Nothing is stored. Not tax advice.",
    parameters: q({ pdf_base64: s("PDF bytes as base64."), image_base64: s("PNG, JPEG, or WebP as base64."), target_format: s("zugferd or xrechnung. Default zugferd.") }, []) },
  { name: "agentshield_einvoice_build", route: "/einvoice-build", description: "Build an XRechnung 3.0.2 XML or a ZUGFeRD 2.4 PDF/A-3 from invoice fields. 0.06 USDC. Missing fields or a failed checker are not charged. Not tax advice. The file is not stored.",
    parameters: q({ format: s("xrechnung or zugferd."), invoice_number: s("Invoice number."), seller: { type: "object" }, buyer: { type: "object" }, lines: { type: "array" }, net_amount: s("Net."), vat_amount: s("VAT."), gross_amount: s("Gross.") }, ["format", "invoice_number", "seller", "buyer", "lines", "net_amount", "vat_amount", "gross_amount"]) },
  { name: "agentshield_choose", route: null, description: "Free. Ask whether a subtask is worth paying for. Returns pay, compute or skip and the route to call.",
    parameters: q({ task: s("One sentence: what you are about to do or look up") }, ["task"]) },
];

// Options:
//   maxUsdc  hard per-call cap. A call above it is not made.
//   onPay    optional callback after each paid call: { tool, route, price_usdc, status, ok, failed, transaction, network, payer }.
//            Silent when not set. Example: onPay: (p) => console.log(`[agentshield] ${p.route} ${p.price_usdc} USDC ${p.transaction}`)
//   dryRun   no payment and no key needed. Each call sends the unpaid request and returns the live price from the 402
//            ({ dryRun: true, would_pay, price_usdc, ... }) or the free 404. It never returns a made-up check result.
//            Also on with env AGENTSHIELD_DRY_RUN=1, for CI. A real check needs a real payment on Base. Sepolia /try routes are experiments, not the production checks.
export function createAgentShield({ key = process.env.X402_PAYER_KEY, ref = process.env.X402_REF, maxUsdc = 0.1, onPay = null,
  dryRun = process.env.AGENTSHIELD_DRY_RUN === "1" } = {}) {
  let paidFetch = null;
  if (!dryRun) {
    if (!key) throw new Error("Set X402_PAYER_KEY, or pass dryRun: true. The key is yours; it never leaves your machine.");
    const account = privateKeyToAccount(key.startsWith("0x") ? key : `0x${key}`);
    paidFetch = wrapFetchWithPayment(globalThis.fetch, new x402Client().register("eip155:8453", new ExactEvmScheme(account)));
  }
  const decode = (h) => { try { return h ? JSON.parse(Buffer.from(h, "base64").toString()) : null; } catch { return null; } };

  async function choose(task) {
    const r = await fetch(`${BASE}/mcp`, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "choose_route", arguments: { task } } }) });
    return JSON.parse((await r.json()).result.content[0].text);
  }

  async function call(name, args = {}) {
    const tool = tools.find((t) => t.name === name);
    if (!tool) throw new Error(`Unknown tool ${name}`);
    if (!tool.route) return choose(args.task);
    const url = new URL(BASE + tool.route);
    const clean = {};
    for (const [k, v] of Object.entries(args)) {
      if (v === undefined || v === "") continue;
      clean[k] = v !== null && typeof v === "object" ? v : String(v);
    }
    // POST bodies keep objects, so /preflight and /payee/batch can send a challenge or rows. GET lookups put public identifiers in the query.
    const isGet = tool.method === "GET";
    const headers = isGet ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" };
    if (ref) headers["x-agent-ref"] = ref;
    if (isGet) for (const [k, v] of Object.entries(clean)) url.searchParams.set(k, v);
    const body = isGet ? undefined : JSON.stringify(clean);
    const method = isGet ? "GET" : "POST";
    const probe = await fetch(url, { method, headers, body });
    // Not 402: a free 404 (unknown input, not charged, do not retry) or an error. Nothing was paid.
    if (probe.status !== 402) return { status: probe.status, charged: false, ...(await probe.json().catch(() => ({}))) };
    const req = decode(probe.headers.get("payment-required"));
    const accept = req?.accepts?.[0];
    const price = accept ? Number(accept.amount) / 1e6 : null;
    if (dryRun) return { dryRun: true, status: 402, charged: false, route: tool.route, price_usdc: price, network: accept?.network ?? null,
      would_pay: price !== null && price <= maxUsdc, note: "Dry run: price from the live 402. No payment, no check result." };
    if (price === null || price > maxUsdc) return { error: `price ${price} USDC exceeds maxUsdc ${maxUsdc}`, charged: false };
    const res = await paidFetch(url, { method, headers, body });
    const out = { status: res.status, ...(await res.json().catch(() => ({}))) };
    const receipt = res.headers.get("x-agentshield-receipt");
    if (receipt) out.receipt = receipt;
    const settle = decode(res.headers.get("payment-response"));
    if (onPay && settle) {
      try {
        await onPay({ tool: name, route: tool.route, price_usdc: price, status: res.status, ok: out.ok ?? null, failed: out.failed ?? [],
          transaction: settle.transaction ?? null, network: settle.network ?? accept.network, payer: settle.payer ?? null });
      } catch { /* a logging hook must not break the call */ }
    }
    return out;
  }

  return { tools, choose, call, dryRun };
}
