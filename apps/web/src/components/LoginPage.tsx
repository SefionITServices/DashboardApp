import { useState, type FormEvent } from "react";
import { useAuthStatus, useLogin, useRegisterAdmin } from "../api";
import { tokens } from "@safon/shared/tokens";

const inputCls =
  "tnum w-full border border-hairline bg-white px-3 py-2 text-[14px] text-ink outline-none transition focus:border-ink";
const labelCls = "block text-[12px] font-medium text-ink-muted";

export function LoginPage() {
  const status = useAuthStatus();
  const needsSetup = status.data?.needsSetup === true;
  const login = useLogin();
  const register = useRegisterAdmin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  const busy = login.isPending || register.isPending;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (needsSetup) {
      if (password !== confirm) return setError("Passwords do not match.");
      if (password.length < 8) return setError("Password must be at least 8 characters.");
      register.mutate({ email, password }, { onError: (err) => setError(err.message) });
    } else {
      login.mutate({ email, password }, { onError: () => setError("Invalid email or password.") });
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-[380px]">
        <p className="text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-faint">Safon · Revenue operations</p>
        <h1 className="mt-2 text-center text-[24px] font-semibold tracking-tight">
          {needsSetup ? "Create the admin account" : "Sign in"}
        </h1>
        <p className="mt-1 text-center text-[13px] text-ink-muted">
          {needsSetup
            ? "No users exist yet. This first account becomes the administrator."
            : "Ad revenue reconciliation dashboard — estimates vs payable truth."}
        </p>

        <form
          onSubmit={onSubmit}
          className="mt-6 space-y-4 border border-hairline bg-white p-5"
          style={{ borderRadius: tokens.radius.lg }}
          noValidate
        >
          <div>
            <label htmlFor="email" className={labelCls}>Email</label>
            <input
              id="email" type="email" autoComplete="username" required value={email}
              onChange={(e) => setEmail(e.target.value)} className={`${inputCls} mt-1`} placeholder="you@safon.com"
            />
          </div>
          <div>
            <label htmlFor="password" className={labelCls}>Password</label>
            <input
              id="password" type="password" autoComplete={needsSetup ? "new-password" : "current-password"} required
              value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputCls} mt-1`} placeholder="••••••••"
            />
          </div>
          {needsSetup && (
            <div>
              <label htmlFor="confirm" className={labelCls}>Confirm password</label>
              <input
                id="confirm" type="password" autoComplete="new-password" required value={confirm}
                onChange={(e) => setConfirm(e.target.value)} className={`${inputCls} mt-1`} placeholder="••••••••"
              />
            </div>
          )}
          {error && <p className="text-[13px] text-bad">{error}</p>}
          {status.data?.dbUnavailable && (
            <p className="text-[13px] text-warn">Database is not configured on the server — login is unavailable until DATABASE_URL is set.</p>
          )}
          <button
            type="submit" disabled={busy}
            className="w-full bg-ink px-4 py-2.5 text-[14px] font-medium text-white transition hover:bg-stone-800 disabled:opacity-50"
            style={{ borderRadius: tokens.radius.md }}
          >
            {busy ? "Please wait…" : needsSetup ? "Create account & sign in" : "Sign in"}
          </button>
        </form>
        <p className="mt-4 text-center text-[12px] text-ink-faint">Private dashboard. API keys live only on the server.</p>
      </div>
    </div>
  );
}
