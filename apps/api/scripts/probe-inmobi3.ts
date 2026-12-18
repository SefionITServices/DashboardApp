/**
 * InMobi auth variant probe #3. Prints ONLY statuses, response field NAMES,
 * and error codes/messages. Never prints credential values or tokens.
 */
import { env } from "../src/env.js";

const key = env.INMOBI_API_KEY ?? "";
const user = env.INMOBI_USERNAME ?? "";
const acct = env.INMOBI_ACCOUNT_ID;
console.log(`keyPresent=${key.length > 8} keyLen=${key.length} usernamePresent=${user.length > 3} accountIdLen=${acct.length}`);

async function show(label: string, res: Response) {
  const text = await res.text();
  let keys = "none";
  let detail = text.slice(0, 160).replace(/\s+/g, " ");
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    keys = Object.keys(j).join(",");
    const errs = Array.isArray(j.errorList) ? j.errorList : Array.isArray(j.errors) ? j.errors : null;
    if (errs) detail = JSON.stringify(errs).slice(0, 200);
    else if (j.error && typeof j.error === "object") detail = JSON.stringify(j.error).slice(0, 200);
    else if (typeof j.access_token === "string" || typeof j.token === "string" || typeof j.accessToken === "string") detail = "TOKEN-LIKE FIELD PRESENT (value hidden)";
    const list = Array.isArray(j.respList) ? (j.respList as Record<string, unknown>[]) : [];
    if (typeof list[0]?.sessionId === "string") detail = "SESSION OBTAINED (value hidden)";
  } catch { /* non-json */ }
  console.log(`${label}: HTTP ${res.status} keys=${keys} detail=${detail}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// A: legacy session, GET (current connector behaviour)
await show("A session GET", await fetch("https://api.inmobi.com/v1.0/generatesession/generate", {
  headers: { userName: user, secretKey: key },
}));
await sleep(1500);

// B: legacy session, POST headers
await show("B session POST", await fetch("https://api.inmobi.com/v1.0/generatesession/generate", {
  method: "POST",
  headers: { userName: user, secretKey: key, "content-type": "application/json" },
}));
await sleep(1500);

// C: new token endpoint, clientId = accountId
await show("C token clientId=accountId", await fetch("https://api.inmobi.com/api/v3/auth/token", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json" },
  body: JSON.stringify({ clientId: acct, clientSecret: key }),
}));
await sleep(1500);

// D: new token endpoint, clientId = username
await show("D token clientId=username", await fetch("https://api.inmobi.com/api/v3/auth/token", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json" },
  body: JSON.stringify({ clientId: user, clientSecret: key }),
}));

console.log("Probe done.");
