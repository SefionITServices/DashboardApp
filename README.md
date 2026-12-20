# Safon Ad Performance Dashboard

Private revenue-operations dashboard: **LevelPlay mediation estimates vs network-dashboard payable truth**, side by side, never summed. Full rationale, data rules, and design system: [`MASTER_PLAN.md`](./MASTER_PLAN.md).

## Stack

| App | Tech | Port |
|---|---|---|
| `apps/web` | React **19.3.0** + Vite 7 + Tailwind v4 + Recharts 3 + TanStack Query | 5173 |
| `apps/mobile` | Expo **SDK 58** (RN 0.88.2, React 19.3.0) | Expo dev server |
| `apps/api` | Hono on Node 22 | 3002 |
| `packages/shared` | Types + Zod + KPI math + design tokens + demo generator (web/mobile/API emit identical numbers) | — |
| `packages/db` | Drizzle ORM + PostgreSQL 16 (`NUMERIC(14,6)` money) | 5432 |

React is pinned to `19.3.0` in web and mobile because Expo SDK 58's native renderer is compiled against exactly that React — one React per monorepo, no duplicate-instance hook crashes.

## Run it (demo mode, no credentials needed)

```powershell
pnpm install
pnpm dev                                   # API :3002 + Web :5173 (DEMO_MODE=true by default)
# open http://localhost:5173
pnpm --filter @safon/mobile start          # Expo — press w/a/i or scan the QR with Expo Go
```

Demo data is deterministic and seeded around the real 2026-12-17 observation (LevelPlay Meta estimate $15.53 since 7 Dec vs Meta payable ≈ $0), so the Meta variance story is visible on first load.

## Database (optional for demo)

```powershell
docker compose up -d db                    # Postgres 16 — requires Docker Desktop running
$env:DATABASE_URL = "postgres://safon:safon@localhost:5432/safon_ads"
pnpm --filter @safon/db db:push            # or apply drizzle/0000_*.sql
```

## Going live (v2/v3)

1. Copy `apps/api/.env.example` → `apps/api/.env`; enter keys via secure entry only (never chat/files/git). Set `DEMO_MODE=false` and `DATABASE_URL`.
2. LevelPlay: Secret Key + Refresh Token (24h bearer auto-refresh in `connectors/levelplay.ts`).
3. Meta: **Business System User token** with `read_audience_network_insights` (avoids 60-day user-token expiry).
4. Unity / InMobi keys per `MASTER_PLAN.md` §6. Liftoff stays `PENDING_CREDENTIALS` until its Reporting API Key arrives.
5. Daily sync (`POST /api/sync/run`, pg-boss 06:00 UTC, rolling 14-day lookback) UPSERTs into `daily_metrics`, keeping the two ledgers in separate columns. Verify each connector's field names against the network's current docs before trusting live numbers.
6. Set `API_TOKEN` before exposing the API beyond localhost (mobile: `EXPO_PUBLIC_API_URL`).

## Login, Settings & Docker deployment

- **Auth**: first visit (no users) → create the admin account on the login page. Admins manage users (Users tab) and API keys; regular users view dashboards only. Passwords are scrypt-hashed; sessions are HS256 JWT cookies (mobile uses Bearer tokens). Change your password under Settings.
- **Settings & API keys** (admin): paste/rotate each network's key, Test the connection, or Run sync now. Keys are stored only in the server's `.env` (`CREDENTIALS_PATH` in Docker) and never returned to the browser.
- **VPS deployment**: see [`DEPLOY.md`](./DEPLOY.md) — fill the root `.env`, run `./deploy.sh`. Web (nginx), API and Postgres come up together; only the web port is published.

## Verified

TypeScript strict passes in all 5 packages · web production build passes · Expo Android bundle exports (633 modules) · API endpoints sanity-checked (range validation, sync status, demo invariants: Liftoff payable stays `null`, Meta threshold suppression never renders as $0).

**Live (2026-12-18):** LevelPlay + Meta connectors verified against the real APIs — first sync persisted 154 rows into Postgres (host port **5433**, since 5432 is taken by a native PostgreSQL). 14-day headline matches the original observation: LevelPlay Meta estimate ≈ $15.52 vs Meta payable threshold-suppressed (shown as "Below reporting threshold", never $0). Unity Ads awaits its API key; InMobi session generation currently fails server-side (`AUTH0_OBTAIN_TOKEN_FAILED` — verify the entered key is the Reporting API Key from InMobi Account Settings → API Key). Credentials are entered locally via `scripts\set-keys.bat` (masked prompts, preserve-on-skip) into the gitignored `apps/api/.env`.
