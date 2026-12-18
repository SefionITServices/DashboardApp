/** Prod-stack probe via nginx (default http://localhost:8090). Printed outcomes only. */
const B = process.env.PROD_BASE ?? "http://localhost:8090";
let cookie = "";

async function call(p, init) {
  const r = await fetch(B + p, { ...init, headers: { "content-type": "application/json", cookie, ...(init?.headers ?? {}) } });
  const sc = r.headers.get("set-cookie");
  if (sc) cookie = sc.split(";")[0];
  const b = await r.json().catch(() => ({}));
  return { s: r.status, b };
}

const home = await fetch(B + "/");
console.log("web / http=", home.status, "hasRootDiv=", (await home.text()).includes("root"));

let r = await call("/api/auth/status");
console.log("status", r.s, "needsSetup=", r.b.needsSetup);

r = await call("/api/auth/register", { method: "POST", body: JSON.stringify({ email: "prod-test@safon.local", password: "ProdTest2026!x" }) });
console.log("register", r.s, "role=", r.b.user?.role);

r = await call("/api/auth/me");
console.log("me", r.s, r.b.user?.email);

r = await call("/api/settings/credentials");
console.log("credentials", r.s, (r.b.credentials ?? []).map((c) => `${c.envName}=${c.present}`).join(" "));

r = await call("/api/settings/credentials", { method: "POST", body: JSON.stringify({ values: { UNITY_API_KEY: "dummyprodkey123456" } }) });
console.log("save unity dummy", r.s, "ok=", r.b.ok);

r = await call("/api/settings/credentials");
const u = (r.b.credentials ?? []).find((c) => c.envName === "UNITY_API_KEY");
console.log("unity present after save=", u?.present);

r = await call("/api/dashboard?range=7d");
console.log("dashboard", r.s, "demo=", r.b.demo, "networks=", (r.b.networks ?? []).length);

r = await call("/api/auth/logout", { method: "POST" });
console.log("logout", r.s);
console.log("Prod probe done.");
