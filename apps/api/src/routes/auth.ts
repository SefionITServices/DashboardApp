import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@safon/db";
import { hashPassword, requireAuth, setAuthCookie, clearAuthCookie, signToken, verifyPassword, type AuthUser } from "../auth.js";

export const authRoutes = new Hono();

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(200),
});

function publicUser(u: typeof schema.users.$inferSelect) {
  return { id: u.id, email: u.email, role: u.role, disabled: u.disabled, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt };
}

async function userCount(): Promise<number> {
  const db = getDb();
  if (!db) return -1;
  const rows = await db.select({ id: schema.users.id }).from(schema.users);
  return rows.length;
}

authRoutes.get("/status", async (c) => {
  const db = getDb();
  if (!db) return c.json({ needsSetup: false, dbUnavailable: true });
  return c.json({ needsSetup: (await userCount()) === 0, dbUnavailable: false });
});

authRoutes.post("/register", async (c) => {
  const db = getDb();
  if (!db) return c.json({ error: "database_not_configured" }, 503);
  if ((await userCount()) > 0) return c.json({ error: "registration_closed" }, 403);
  const parsed = credentialsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_input", detail: "valid email and password (min 8 chars) required" }, 400);
  const [created] = await db
    .insert(schema.users)
    .values({ email: parsed.data.email.toLowerCase(), passwordHash: hashPassword(parsed.data.password), role: "admin" })
    .returning();
  const user: AuthUser = { id: created!.id, email: created!.email, role: created!.role };
  const token = signToken(user);
  setAuthCookie(c, token);
  return c.json({ user: publicUser(created!), token }, 201);
});

authRoutes.post("/login", async (c) => {
  const db = getDb();
  if (!db) return c.json({ error: "database_not_configured" }, 503);
  // Login accepts any password length (min-length is enforced when a password
  // is SET via register/change — existing short passwords must still verify).
  const loginSchema = z.object({ email: z.string().email(), password: z.string().min(1).max(200) });
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
  const [found] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email.toLowerCase()));
  if (!found || found.disabled || !verifyPassword(parsed.data.password, found.passwordHash)) {
    return c.json({ error: "invalid_credentials" }, 401);
  }
  await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, found.id));
  const user: AuthUser = { id: found.id, email: found.email, role: found.role };
  const token = signToken(user);
  setAuthCookie(c, token);
  return c.json({ user: publicUser(found), token });
});

authRoutes.post("/logout", (c) => {
  clearAuthCookie(c);
  return c.json({ ok: true });
});

authRoutes.get("/me", requireAuth, async (c) => {
  const db = getDb();
  const user = c.get("user") as AuthUser;
  if (!db) return c.json({ user });
  const [found] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!found || found.disabled) return c.json({ error: "unauthorized" }, 401);
  return c.json({ user: publicUser(found) });
});

authRoutes.post("/change-password", requireAuth, async (c) => {
  const db = getDb();
  if (!db) return c.json({ error: "database_not_configured" }, 503);
  const schemaChange = z.object({ currentPassword: z.string(), newPassword: z.string().min(8).max(200) });
  const parsed = schemaChange.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
  const user = c.get("user") as AuthUser;
  const [found] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
  if (!found || !verifyPassword(parsed.data.currentPassword, found.passwordHash)) {
    return c.json({ error: "current_password_incorrect" }, 401);
  }
  await db.update(schema.users).set({ passwordHash: hashPassword(parsed.data.newPassword) }).where(eq(schema.users.id, user.id));
  return c.json({ ok: true });
});

/* ---------- Admin user management ---------- */

authRoutes.get("/users", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  if (user.role !== "admin") return c.json({ error: "admin_required" }, 403);
  const db = getDb();
  if (!db) return c.json({ error: "database_not_configured" }, 503);
  const rows = await db.select().from(schema.users).orderBy(schema.users.id);
  return c.json({ users: rows.map(publicUser) });
});

authRoutes.post("/users", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  if (user.role !== "admin") return c.json({ error: "admin_required" }, 403);
  const db = getDb();
  if (!db) return c.json({ error: "database_not_configured" }, 503);
  const parsed = credentialsSchema.extend({ role: z.enum(["admin", "user"]).default("user") }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
  const email = parsed.data.email.toLowerCase();
  const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (existing) return c.json({ error: "email_taken" }, 409);
  const [created] = await db
    .insert(schema.users)
    .values({ email, passwordHash: hashPassword(parsed.data.password), role: parsed.data.role })
    .returning();
  return c.json({ user: publicUser(created!) }, 201);
});

authRoutes.patch("/users/:id", requireAuth, async (c) => {
  const user = c.get("user") as AuthUser;
  if (user.role !== "admin") return c.json({ error: "admin_required" }, 403);
  const db = getDb();
  if (!db) return c.json({ error: "database_not_configured" }, 503);
  const id = Number(c.req.param("id"));
  if (!Number.isInteger(id)) return c.json({ error: "invalid_id" }, 400);
  const parsed = z
    .object({
      disabled: z.boolean().optional(),
      role: z.enum(["admin", "user"]).optional(),
      password: z.string().min(8).max(200).optional(),
    })
    .safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_input" }, 400);
  const patch: Partial<typeof schema.users.$inferInsert> = {};
  if (parsed.data.disabled !== undefined) patch.disabled = parsed.data.disabled;
  if (parsed.data.role !== undefined) patch.role = parsed.data.role;
  if (parsed.data.password !== undefined) patch.passwordHash = hashPassword(parsed.data.password);
  const [updated] = await db.update(schema.users).set(patch).where(eq(schema.users.id, id)).returning();
  if (!updated) return c.json({ error: "not_found" }, 404);
  return c.json({ user: publicUser(updated) });
});
