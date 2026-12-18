import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { authSecret, env } from "./env.js";

/* ---------- Password hashing (scrypt, no external deps) ---------- */

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split(":");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/* ---------- HS256 JWT (manual, dependency-free) ---------- */

export interface AuthUser {
  id: number;
  email: string;
  role: string;
}

declare module "hono" {
  interface ContextVariableMap {
    user: AuthUser;
  }
}

const b64url = (buf: Buffer | string): string => Buffer.from(buf).toString("base64url");
const TOKEN_TTL_SEC = 7 * 24 * 60 * 60;

export function signToken(user: AuthUser): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(JSON.stringify({ sub: user.id, email: user.email, role: user.role, iat: now, exp: now + TOKEN_TTL_SEC }));
  const sig = createHmac("sha256", authSecret()).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}

export function verifyToken(token: string): AuthUser | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts as [string, string, string];
  const expected = createHmac("sha256", authSecret()).update(`${header}.${payload}`).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>;
    if (typeof body.exp !== "number" || body.exp < Math.floor(Date.now() / 1000)) return null;
    return { id: Number(body.sub), email: String(body.email ?? ""), role: String(body.role ?? "user") };
  } catch {
    return null;
  }
}

/* ---------- Cookie + middleware ---------- */

export const AUTH_COOKIE = "safon_session";

export function setAuthCookie(c: Context, token: string): void {
  setCookie(c, AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "Lax",
    secure: env.COOKIE_SECURE,
    path: "/",
    maxAge: TOKEN_TTL_SEC,
  });
}

export function clearAuthCookie(c: Context): void {
  deleteCookie(c, AUTH_COOKIE, { path: "/" });
}

export function tokenFromRequest(c: Context): string | null {
  const cookie = getCookie(c, AUTH_COOKIE);
  if (cookie) return cookie;
  const header = c.req.header("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

export const requireAuth: MiddlewareHandler = async (c, next) => {
  const token = tokenFromRequest(c);
  const user = token ? verifyToken(token) : null;
  if (!user) return c.json({ error: "unauthorized" }, 401);
  c.set("user", user);
  await next();
};

export const requireAdmin: MiddlewareHandler = async (c, next) => {
  const user = c.get("user") as AuthUser | undefined;
  if (!user) return c.json({ error: "unauthorized" }, 401);
  if (user.role !== "admin") return c.json({ error: "admin_required" }, 403);
  await next();
};
