import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { DashboardResponse, RangeKey } from "@safon/shared";

/** In Docker/VPS deploys the web app is served same-origin behind nginx (/api proxy).
 *  In local dev Vite runs on :5173 and the API on :3002 (CORS + credentials allow it). */
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "";

export const UNAUTHORIZED_EVENT = "safon-unauthorized";

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${API_BASE}${path}`, { credentials: "include", ...init });
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }
  return res;
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, { headers: { "content-type": "application/json", ...(init?.headers ?? {}) }, ...init });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof body.error === "string" ? body.error : `Request failed (${res.status})`);
  return body as T;
}

/* ---------- Dashboard ---------- */

export interface DashboardQueryInput {
  range?: RangeKey;
  from?: string;
  to?: string;
  app?: string;
}

export function useDashboard(q: DashboardQueryInput) {
  const params = new URLSearchParams();
  if (q.range) params.set("range", q.range);
  if (q.from) params.set("from", q.from);
  if (q.to) params.set("to", q.to);
  if (q.app) params.set("app", q.app);
  const qs = params.toString();
  return useQuery({
    queryKey: ["dashboard", q],
    queryFn: () => json<DashboardResponse>(`/api/dashboard${qs ? `?${qs}` : ""}`),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });
}

/* ---------- Auth ---------- */

export interface AppUser {
  id: number;
  email: string;
  role: string;
  disabled: boolean;
  createdAt?: string;
  lastLoginAt?: string | null;
}

export function useAuthStatus() {
  return useQuery({ queryKey: ["auth-status"], queryFn: () => json<{ needsSetup: boolean; dbUnavailable: boolean }>("/api/auth/status"), staleTime: 30_000 });
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const res = await apiFetch("/api/auth/me");
      if (!res.ok) return null;
      return ((await res.json()) as { user: AppUser }).user;
    },
    retry: false,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      json<{ user: AppUser }>("/api/auth/login", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["me"] }),
  });
}

export function useRegisterAdmin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string }) =>
      json<{ user: AppUser }>("/api/auth/register", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["auth-status"] });
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => json<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
    onSuccess: () => {
      qc.setQueryData(["me"], null);
      void qc.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: { currentPassword: string; newPassword: string }) =>
      json<{ ok: boolean }>("/api/auth/change-password", { method: "POST", body: JSON.stringify(input) }),
  });
}

/* ---------- Settings: credentials ---------- */

export interface CredentialStatus {
  envName: string;
  label: string;
  hint: string;
  present: boolean;
  length: number;
}

export function useCredentialStatus() {
  return useQuery({
    queryKey: ["credentials"],
    queryFn: () => json<{ credentials: CredentialStatus[]; demo: boolean }>("/api/settings/credentials"),
    retry: false,
  });
}

export function useSaveCredentials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (values: Record<string, string>) =>
      json<{ ok: boolean }>("/api/settings/credentials", { method: "POST", body: JSON.stringify({ values }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["credentials"] }),
  });
}

export function useTestConnector() {
  return useMutation({
    mutationFn: (id: string) =>
      json<{ id: string; label: string; ok: boolean; pending?: boolean; rows?: number; error?: string }>(`/api/settings/test/${id}`, { method: "POST" }),
  });
}

export function useSyncNow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => json<{ ok: boolean; rows: number }>("/api/settings/sync-now", { method: "POST" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      void qc.invalidateQueries({ queryKey: ["credentials"] });
    },
  });
}

/* ---------- Users (admin) ---------- */

export function useUsers() {
  return useQuery({ queryKey: ["users"], queryFn: () => json<{ users: AppUser[] }>("/api/auth/users"), retry: false });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { email: string; password: string; role: string }) =>
      json<{ user: AppUser }>("/api/auth/users", { method: "POST", body: JSON.stringify(input) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["users"] }),
  });
}

export function usePatchUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: number; disabled?: boolean; role?: string; password?: string }) =>
      json<{ user: AppUser }>(`/api/auth/users/${input.id}`, { method: "PATCH", body: JSON.stringify(input) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["users"] }),
  });
}
