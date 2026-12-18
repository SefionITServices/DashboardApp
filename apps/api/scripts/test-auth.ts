/**
 * Auth E2E probe (throwaway admin). Prints outcomes only — never passwords/tokens.
 * Run: pnpm --filter @safon/api exec tsx scripts/test-auth.ts
 */
const BASE = "http://localhost:3001";
let cookie = "";

async function call(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "content-type": "application/json", cookie, ...(init?.headers ?? {}) },
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0] ?? cookie;
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

const status0 = await call("/api/auth/status");
console.log(`status needsSetup=${String((status0.body as { needsSetup?: boolean }).needsSetup)} http=${status0.status}`);

const reg = await call("/api/auth/register", {
  method: "POST",
  body: JSON.stringify({ email: "test-admin@safon.local", password: "TestPass2026!x" }),
});
console.log(`register http=${reg.status} role=${String((reg.body.user as { role?: string } | undefined)?.role)} cookieSet=${cookie.length > 0}`);

const me = await call("/api/auth/me");
console.log(`me http=${me.status} email=${String((me.body.user as { email?: string } | undefined)?.email)}`);

const dash = await call("/api/dashboard?range=7d");
console.log(`dashboard http=${dash.status} demo=${String((dash.body as { demo?: boolean }).demo)}`);

const creds = await call("/api/settings/credentials");
const list = (creds.body as { credentials?: { envName: string; present: boolean }[] }).credentials ?? [];
console.log(`credentials http=${creds.status}: ${list.map((c) => `${c.envName}=${c.present}`).join(" ")}`);

const save = await call("/api/settings/credentials", { method: "POST", body: JSON.stringify({ values: { UNITY_API_KEY: "dummytestkey123456" } }) });
console.log(`save dummy unity http=${save.status} ok=${String((save.body as { ok?: boolean }).ok)}`);

const creds2 = await call("/api/settings/credentials");
const unity2 = ((creds2.body as { credentials?: { envName: string; present: boolean }[] }).credentials ?? []).find((c) => c.envName === "UNITY_API_KEY");
console.log(`unity present after save=${String(unity2?.present)}`);

const testUnity = await call("/api/settings/test/unity_ads", { method: "POST" });
console.log(`unity test (dummy key, expect failure handled): http=${testUnity.status} ok=${String((testUnity.body as { ok?: boolean }).ok)}`);

const clear = await call("/api/settings/credentials", { method: "POST", body: JSON.stringify({ values: { UNITY_API_KEY: "" } }) });
console.log(`clear dummy unity http=${clear.status} ok=${String((clear.body as { ok?: boolean }).ok)}`);

const wrongPw = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ email: "test-admin@safon.local", password: "wrong-password" }) });
console.log(`wrong password login http=${wrongPw.status} (expect 401)`);

const out = await call("/api/auth/logout", { method: "POST" });
console.log(`logout http=${out.status}`);
const me2 = await call("/api/auth/me");
console.log(`me after logout http=${me2.status} (expect 401)`);
console.log("Auth probe done. NOTE: delete test-admin@safon.local from DB when finished.");
