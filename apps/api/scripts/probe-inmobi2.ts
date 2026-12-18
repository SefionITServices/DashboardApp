/**
 * InMobi new-auth probe: POST /api/v3/auth/token (clientId/clientSecret shape
 * seen in third-party conformance notes). Prints ONLY statuses, response
 * field NAMES, and error codes/messages. Never prints credential values.
 */
import { env } from "../src/env.js";

const key = env.INMOBI_API_KEY ?? "";
async function attempt(label: string, url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let keys = "none";
  let msg = text.slice(0, 180);
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    keys = Object.keys(j).join(",");
    const errObj = j.error as Record<string, unknown> | undefined;
    msg = errObj ? `${String(errObj.code ?? "")} ${String(errObj.message ?? "").slice(0, 140)}` : text.slice(0, 180);
    if (typeof j.access_token === "string" || typeof j.token === "string") msg = "token-like field present (value not printed)";
  } catch { /* non-json */ }
  console.log(`${label}: HTTP ${res.status} keys=${keys} detail=${msg}`);
}

console.log(`keyPresent=${key.length > 8} keyLen=${key.length} accountIdLen=${env.INMOBI_ACCOUNT_ID.length}`);
await attempt("A clientId=accountId", "https://api.inmobi.com/api/v3/auth/token", { clientId: env.INMOBI_ACCOUNT_ID, clientSecret: key });
await attempt("B client_id/secret oauth", "https://api.inmobi.com/api/v3/auth/token", { client_id: env.INMOBI_ACCOUNT_ID, client_secret: key, grant_type: "client_credentials" });
await attempt("C iam token", "https://iam.inmobi.com/api/v3/auth/token", { clientId: env.INMOBI_ACCOUNT_ID, clientSecret: key });
console.log("Probe done.");
