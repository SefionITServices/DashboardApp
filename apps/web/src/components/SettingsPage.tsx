import { useState, type FormEvent } from "react";
import { Check, KeyRound, Loader2, PlugZap, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useChangePassword, useCredentialStatus, useSaveCredentials, useSyncNow, useTestConnector, type CredentialStatus } from "../api";
import { tokens } from "@safon/shared/tokens";
import { UsersPage } from "./UsersPage";

const TEST_ID_BY_ENV: Record<string, string> = {
  LEVELPLAY_SECRET_KEY: "levelplay",
  LEVELPLAY_REFRESH_TOKEN: "levelplay",
  META_SYSTEM_USER_TOKEN: "meta",
  UNITY_API_KEY: "unity_ads",
  INMOBI_API_KEY: "inmobi",
  LIFTOFF_REPORTING_API_KEY: "liftoff",
  INMOBI_USERNAME: "inmobi",
  GOOGLE_ADS_CUSTOMER_ID: "google_ads",
  GOOGLE_REFRESH_TOKEN: "google_ads",
  GA4_PROPERTY_ID: "ga4",
  GA4_SERVICE_ACCOUNT_JSON: "ga4",
};

export type SettingsTab = "keys" | "users" | "security";

interface TestResult { ok: boolean; text: string }

function CredentialCard({ cred }: { cred: CredentialStatus }) {
  const save = useSaveCredentials();
  const test = useTestConnector();
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const testId = TEST_ID_BY_ENV[cred.envName];

  function onSave(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    save.mutate(
      { [cred.envName]: value.trim() },
      {
        onSuccess: () => {
          setValue("");
          setSaved(true);
          setTimeout(() => setSaved(false), 2500);
        },
      },
    );
  }

  function onTest() {
    if (!testId) return;
    setResult(null);
    test.mutate(testId, {
      onSuccess: (r) =>
        setResult(
          r.ok
            ? { ok: true, text: `Connected — ${r.rows ?? 0} rows in last 3 days` }
            : { ok: false, text: r.error ?? (r.pending ? "Not configured yet" : "Connection failed") },
        ),
      onError: (err) => setResult({ ok: false, text: err.message }),
    });
  }

  return (
    <div className="border border-hairline bg-white px-4 py-3.5" style={{ borderRadius: tokens.radius.md }}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <KeyRound size={14} className="text-ink-faint" /> {cred.label}
        </p>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${
            cred.present ? "text-payable ring-hairline" : "text-warn ring-amber-200 bg-amber-50"
          }`}
        >
          {cred.present ? <><Check size={11} /> Set ({cred.length} chars)</> : "Not set"}
        </span>
      </div>
      <p className="mt-0.5 text-[12px] text-ink-muted">{cred.hint}</p>
      <form onSubmit={onSave} className="mt-2.5 flex gap-2">
        <input
          type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)}
          placeholder={cred.present ? "Paste a new value to replace…" : "Paste API key…"}
          aria-label={`${cred.label} value`}
          className="tnum min-w-0 flex-1 border border-hairline bg-white px-2.5 py-1.5 text-[13px] outline-none focus:border-ink"
        />
        <button
          type="submit" disabled={!value.trim() || save.isPending}
          className="shrink-0 bg-ink px-3 py-1.5 text-[13px] font-medium text-white disabled:opacity-40"
          style={{ borderRadius: tokens.radius.sm }}
        >
          {save.isPending ? "Saving…" : "Save"}
        </button>
        {testId && (
          <button
            type="button" onClick={onTest} disabled={test.isPending}
            className="inline-flex shrink-0 items-center gap-1 px-2.5 py-1.5 text-[13px] font-medium text-ink ring-1 ring-hairline transition hover:bg-stone-100 disabled:opacity-40"
            style={{ borderRadius: tokens.radius.sm }}
          >
            {test.isPending ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />} Test
          </button>
        )}
      </form>
      {saved && <p className="mt-1.5 flex items-center gap-1 text-[12px] text-payable"><Check size={12} /> Saved on the server — takes effect immediately.</p>}
      {save.isError && <p className="mt-1.5 text-[12px] text-bad">Save failed: {save.error.message}</p>}
      {result && (
        <p className={`mt-1.5 flex items-start gap-1 text-[12px] ${result.ok ? "text-payable" : "text-bad"}`}>
          {result.ok ? <Check size={12} className="mt-0.5 shrink-0" /> : <X size={12} className="mt-0.5 shrink-0" />}
          <span>{result.text}</span>
        </p>
      )}
    </div>
  );
}

function KeysTab() {
  const creds = useCredentialStatus();
  const syncNow = useSyncNow();
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  function onSync() {
    setSyncMsg(null);
    syncNow.mutate(undefined, {
      onSuccess: (r) => setSyncMsg(`Sync finished — ${r.rows} rows persisted. Refresh the Revenue dashboard.`),
      onError: (err) => setSyncMsg(`Sync failed: ${err.message}`),
    });
  }

  return (
    <section aria-label="API credentials" className="border border-hairline bg-white px-5 py-4" style={{ borderRadius: tokens.radius.lg }}>
      <h2 className="flex items-center gap-2 text-[14px] font-semibold"><ShieldCheck size={16} className="text-payable" /> Network API credentials</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
        Keys are stored only on the server (the API's .env file) and are never sent back to this browser — this page shows
        only “Set / Not set”. Paste a rotated value and Save; it takes effect immediately (cached tokens are reset). Rotate any key
        in its platform console if it is ever exposed.
      </p>
      {creds.isLoading && <p className="mt-3 text-[13px] text-ink-muted">Loading credential status…</p>}
      {creds.isError && <p className="mt-3 text-[13px] text-bad">Could not load settings (admins only). {creds.error.message}</p>}
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {creds.data?.credentials.map((c) => <CredentialCard key={c.envName} cred={c} />)}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-hairline pt-4">
        <button
          type="button" onClick={onSync} disabled={syncNow.isPending}
          className="inline-flex items-center gap-1.5 bg-ink px-4 py-2 text-[13px] font-medium text-white disabled:opacity-50"
          style={{ borderRadius: tokens.radius.md }}
        >
          {syncNow.isPending ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Run sync now (14-day lookback)
        </button>
        {syncMsg && <span className="text-[13px] text-ink-muted">{syncMsg}</span>}
      </div>
    </section>
  );
}

function SecurityTab() {
  const changePw = useChangePassword();
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);

  function onChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    changePw.mutate(
      { currentPassword: currentPw, newPassword: newPw },
      {
        onSuccess: () => { setCurrentPw(""); setNewPw(""); setPwMsg("Password updated."); },
        onError: (err) => setPwMsg(`Failed: ${err.message}`),
      },
    );
  }

  return (
    <section aria-label="Change password" className="border border-hairline bg-white px-5 py-4" style={{ borderRadius: tokens.radius.lg }}>
      <h2 className="text-[14px] font-semibold">Your password</h2>
      <form onSubmit={onChangePassword} className="mt-3 flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="cur-pw" className="block text-[12px] font-medium text-ink-muted">Current password</label>
          <input id="cur-pw" type="password" autoComplete="current-password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} className="tnum mt-1 border border-hairline px-2.5 py-1.5 text-[13px] outline-none focus:border-ink" />
        </div>
        <div>
          <label htmlFor="new-pw" className="block text-[12px] font-medium text-ink-muted">New password (min 8)</label>
          <input id="new-pw" type="password" autoComplete="new-password" value={newPw} onChange={(e) => setNewPw(e.target.value)} className="tnum mt-1 border border-hairline px-2.5 py-1.5 text-[13px] outline-none focus:border-ink" />
        </div>
        <button type="submit" disabled={changePw.isPending || !currentPw || newPw.length < 8} className="px-4 py-1.5 text-[13px] font-medium text-ink ring-1 ring-hairline hover:bg-stone-100 disabled:opacity-40" style={{ borderRadius: tokens.radius.sm }}>
          Update password
        </button>
        {pwMsg && <span className="text-[13px] text-ink-muted">{pwMsg}</span>}
      </form>
      <p className="mt-2 text-[12px] text-ink-faint">Use a unique password you don't reuse elsewhere. Admins can reset a user's password from the Users tab.</p>
    </section>
  );
}

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "keys", label: "API Keys" },
  { id: "users", label: "Users" },
  { id: "security", label: "Security" },
];

export function SettingsPage({ initialTab = "keys" }: { initialTab?: SettingsTab }) {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  return (
    <div>
      <h1 className="text-[24px] font-semibold leading-tight tracking-tight">Settings</h1>
      <p className="mt-0.5 text-[13px] text-ink-muted">API credentials, users, and your account security — administrators only.</p>
      <div role="tablist" aria-label="Settings sections" className="mt-4 inline-flex flex-wrap gap-1 border border-hairline bg-white p-1" style={{ borderRadius: tokens.radius.lg }}>
        {TABS.map((t) => (
          <button
            key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 text-[13px] font-medium transition ${tab === t.id ? "bg-ink text-white" : "text-ink-muted hover:bg-stone-100"}`}
            style={{ borderRadius: tokens.radius.md }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {tab === "keys" && <KeysTab />}
        {tab === "users" && <UsersPage />}
        {tab === "security" && <SecurityTab />}
      </div>
    </div>
  );
}
