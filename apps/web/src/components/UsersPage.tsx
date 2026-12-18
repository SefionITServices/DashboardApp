import { useState, type FormEvent } from "react";
import { useCreateUser, useMe, usePatchUser, useUsers } from "../api";
import { tokens } from "@safon/shared/tokens";

const inputCls = "tnum border border-hairline px-2.5 py-1.5 text-[13px] outline-none focus:border-ink bg-white";

export function UsersPage() {
  const me = useMe();
  const users = useUsers();
  const createUser = useCreateUser();
  const patchUser = usePatchUser();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"user" | "admin">("user");
  const [msg, setMsg] = useState<string | null>(null);

  function onCreate(e: FormEvent) {
    e.preventDefault();
    setMsg(null);
    createUser.mutate(
      { email, password, role },
      {
        onSuccess: () => { setEmail(""); setPassword(""); setMsg("User created."); },
        onError: (err) => setMsg(`Failed: ${err.message}`),
      },
    );
  }

  return (
    <div className="space-y-4">
      <section aria-label="Users" className="border border-hairline bg-white px-5 py-4" style={{ borderRadius: tokens.radius.lg }}>
        <h2 className="text-[14px] font-semibold">Users</h2>
        <p className="mt-1 text-[13px] text-ink-muted">
          Admins can view dashboards, change API credentials (Settings) and manage users. Regular users can view dashboards only.
        </p>
        {users.isLoading && <p className="mt-3 text-[13px] text-ink-muted">Loading…</p>}
        {users.isError && <p className="mt-3 text-[13px] text-bad">Could not load users (admins only).</p>}
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="border-b border-hairline text-left text-[11px] uppercase tracking-wide text-ink-faint">
                <th className="py-2 pr-3 font-medium">Email</th>
                <th className="py-2 pr-3 font-medium">Role</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Last login</th>
                <th className="py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.data?.users.map((u) => (
                <tr key={u.id} className="border-b border-hairline">
                  <td className="py-2 pr-3 font-medium">{u.email}{me.data && u.id === me.data.id ? <span className="ml-2 text-[11px] text-ink-faint">(you)</span> : null}</td>
                  <td className="py-2 pr-3 capitalize">{u.role}</td>
                  <td className="py-2 pr-3">{u.disabled ? <span className="text-bad">Disabled</span> : <span className="text-payable">Active</span>}</td>
                  <td className="tnum py-2 pr-3 text-ink-muted">{u.lastLoginAt ? new Date(u.lastLoginAt).toISOString().slice(0, 16).replace("T", " ") : "—"}</td>
                  <td className="py-2">
                    <div className="flex gap-2">
                      <button
                        type="button" disabled={patchUser.isPending}
                        onClick={() => patchUser.mutate({ id: u.id, role: u.role === "admin" ? "user" : "admin" })}
                        className="px-2 py-1 text-[12px] font-medium ring-1 ring-hairline hover:bg-stone-100 disabled:opacity-40"
                        style={{ borderRadius: tokens.radius.sm }}
                      >
                        Make {u.role === "admin" ? "user" : "admin"}
                      </button>
                      <button
                        type="button" disabled={patchUser.isPending || (me.data?.id === u.id && !u.disabled)}
                        onClick={() => patchUser.mutate({ id: u.id, disabled: !u.disabled })}
                        className="px-2 py-1 text-[12px] font-medium ring-1 ring-hairline hover:bg-stone-100 disabled:opacity-40"
                        style={{ borderRadius: tokens.radius.sm }}
                      >
                        {u.disabled ? "Enable" : "Disable"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Create user" className="border border-hairline bg-white px-5 py-4" style={{ borderRadius: tokens.radius.lg }}>
        <h2 className="text-[14px] font-semibold">Add a user</h2>
        <form onSubmit={onCreate} className="mt-3 flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="nu-email" className="block text-[12px] font-medium text-ink-muted">Email</label>
            <input id="nu-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputCls} mt-1 w-[220px]`} placeholder="teammate@safon.com" />
          </div>
          <div>
            <label htmlFor="nu-pw" className="block text-[12px] font-medium text-ink-muted">Temporary password (min 8)</label>
            <input id="nu-pw" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputCls} mt-1 w-[200px]`} placeholder="••••••••" />
          </div>
          <div>
            <label htmlFor="nu-role" className="block text-[12px] font-medium text-ink-muted">Role</label>
            <select id="nu-role" value={role} onChange={(e) => setRole(e.target.value as "user" | "admin")} className={`${inputCls} mt-1`}>
              <option value="user">User (view only)</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <button type="submit" disabled={createUser.isPending} className="bg-ink px-4 py-1.5 text-[13px] font-medium text-white disabled:opacity-50" style={{ borderRadius: tokens.radius.sm }}>
            Create user
          </button>
          {msg && <span className="text-[13px] text-ink-muted">{msg}</span>}
        </form>
        <p className="mt-2 text-[12px] text-ink-faint">Share the temporary password securely (not chat) and ask the user to change it from Settings → Your password after first login.</p>
      </section>
    </div>
  );
}
