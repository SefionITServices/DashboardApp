# Safon Ad Performance Dashboard — Master Plan

> Status: **LIVE for LevelPlay + Meta (verified 2026-12-18)** — first sync persisted 154 rows; dashboard `demo=false`. Unity pending key, InMobi blocked on session auth (AUTH0 error), Liftoff pending issuance. Demo mode remains available via `DEMO_MODE=true`. · Prepared 2026-12-17 · Supersedes plan-only notes in `safon-revenue-dashboard-plan.md`
> All money: USD. All dates: **UTC** (labelled in UI). Estimates and payable figures are **never summed together**.

## 1. Problem

Safon monetization is split across LevelPlay (mediation *estimate*) and each ad network's own dashboard (*payable truth*). The numbers disagree — e.g. on 2026-12-17 LevelPlay estimated Meta Bidding at $15.53 since 7 Dec while Meta's own dashboard showed ~$0 — and checking means opening five consoles. One private dashboard pulling every platform's reporting API daily fixes both problems: one glanceable truth, and a reconciliation gap that is visible, dated, and explainable.

## 2. Locked technology decisions

| Layer | Choice | Version pin | Why |
|---|---|---|---|
| Runtime / PM | Node + pnpm workspaces | Node 22 LTS, pnpm 10 | Shared code, one lockfile, fast installs |
| Language | TypeScript (strict) end-to-end | latest 5.x | API ↔ Web ↔ Mobile contract safety |
| Web | React + Vite + Tailwind CSS v4 | **React 19.3.0** | Latest stable React 19.3 line; Vite for fast HMR on dense tables |
| Mobile | Expo (Expo Router-free minimal app in v1) | **Expo SDK 58 / RN 0.88 / React 19.3.0** | SDK 58 is the latest stable Expo; its native renderer is compiled against React 19.3.0 — web and mobile pin the *same* React to avoid duplicate-React hook crashes in the monorepo. Canary/experimental builds are never used in production financial apps. |
| API | Hono on Node | latest | Tiny, fast, typed handlers; Adapter pattern per network |
| DB | PostgreSQL 16 + Drizzle ORM | `NUMERIC(14,6)` for money | Exact decimal money; no float drift. Local via `docker-compose.yml` |
| Jobs | pg-boss (Postgres-backed) | — | Daily cron + retries, no Redis needed |
| Data fetching | TanStack Query (web + mobile) | — | Cache, refetch, stale-while-revalidate; `useTransition` keeps old numbers legible during range changes |
| Charts web | Recharts 3 | React 19 compatible | Solid vs dashed series, shaded provisional zone |
| Validation | Zod (shared) | — | One schema validates API input/output, env, and connector payloads |
| Auth (v1) | Env token on API (`API_TOKEN`), secrets server-side only | — | Third-party ad credentials never reach clients. Mobile adds biometric unlock in v1.1; private-network (Tailscale) deployment option documented in README |

**React version rule:** pin `react@19.3.0` + `react-dom@19.3.0` in both apps via exact versions (patch bumps to 19.3.x are safe; major/minor bumps must wait for the matching Expo SDK).

## 3. Architecture

```
apps/web (React 19.3, Vite, :5173) ─┐
apps/mobile (Expo SDK 58) ──────────┼─► apps/api (Hono, :3002) ─► connectors ─► LevelPlay / Meta / Unity / InMobi / Liftoff APIs
packages/shared (types, Zod, KPI math, tokens, demo-data generator) │
packages/db (Drizzle schema, client, seed) ─────────────────────────┘
PostgreSQL 16 (docker-compose, :5432) ◄── pg-boss scheduler (daily 06:00 UTC, rolling 14-day lookback UPSERT)
```

### Data rules (non-negotiable)

1. **Two ledgers, never summed.** `mediation_estimates` (LevelPlay) vs `payable_truth` (network dashboards) live in separate columns/tables; every total is labelled with which ledger it belongs to.
2. **Rolling lookback sync.** Daily job re-fetches the last **14 days** (and days 1–35 of each month) with idempotent `UPSERT (date, network, format)` because networks retroactively claw back revenue (IVT). Raw responses are kept in `raw_snapshots` so adjustments are auditable.
3. **Maturity states.** `today` = Live/Partial, `yesterday` = Provisional, `≤ T-2` = Settled. Discrepancy *alerts* only fire on settled days; unsettled days render hatched/"Provisional".
4. **Explicit absence states — never coerce missing to $0.00:**
   `VERIFIED_ZERO` · `THRESHOLD_SUPPRESSED` (Meta low volume) · `PENDING_CREDENTIALS` (Liftoff) · `SUNSET` (ironSource Ads after 2026-12-31) · `SYNC_ERROR` · `OK`
5. **Matched-only variance.** Headline variance compares only networks that have *both* ledgers. Unmatched mediation revenue shows separately as "Estimate-only (unreconciled)".
6. **Timezone honesty.** Meta buckets in Pacific; we normalize to UTC, label it, and the 7-day rolling view absorbs boundary jitter.
7. **Money math.** `NUMERIC(14,6)` in Postgres, integer micros in TS where possible, `Intl.NumberFormat` USD (2dp display, tabular numerals). eCPM = revenue/impressions×1000; Fill % = impressions/requests; Show % = impressions shown/requests filled (per network definitions, stored as reported).
8. **Tokens stay server-side.** LevelPlay 24h bearer auto-refresh; Meta **Business System User token** (avoids 60-day user-token expiry) with `read_audience_network_insights`; all behind the `NetworkConnector` interface with backoff on 429/5xx.

## 4. Design system — anti-"AI slop" rules

Reference patterns: Stripe, Linear, Baremetrics, Bloomberg terminals. Banned: purple/cyan gradients, glassmorphism, glowing borders, decorative icon cards, donut/pie charts, rainbow series, mixing ledgers into one total.

- **Palette:** warm paper background `#FAFAF9`, ink `#18181B`, hairlines `#E7E5E4`. Payable = deep green `#047857` (solid), Estimate = slate `#64748B` (dashed), Variance bad = `#B91C1C`, warn = `#B45309`, neutral = stone. One accent, semantic only.
- **Type:** system sans stack; `font-variant-numeric: tabular-nums` on every figure so decimals align. KPI numbers are typographic, in open ledger rows — no card-in-card boxes.
- **Layout (Dual-Ledger hierarchy):**
  1. Context bar — app, range (`7D/14D/30D/MTD`), UTC badge, sync-health pill
  2. Dual-ledger strip — Payable (primary) vs Matched Estimate (secondary) vs Delta $/%
  3. Residual-gap chart — solid payable line, dashed estimate line, shaded band between, hatched provisional zone
  4. Reconciliation matrix — dense table, inline variance bars, expandable format rows (Banner/Interstitial/Rewarded/Native)
- **Web vs Mobile density:** web = multi-column matrix; mobile = stacked network ledger cards + horizontal variance bars (same hierarchy, same tokens from `packages/shared`). No 12-column horizontal scroll on phones.

## 5. Phases

- [x] **v1 — LevelPlay only + demo mode.** Monorepo, shared contract, DB schema, Hono API with connector interface + deterministic demo data (no credentials needed to run), React web dashboard, Expo mobile summary. *This build.*
- [x] **v2 (partial, live 2026-12-18) — Payable truth.** LevelPlay Reporting API v1 (header auth; date,adNetwork,adFormat breakdowns; appRequests rejected with adNetwork) and Meta Reporting API v2 (adnetworkanalytics, placement_name formats, omitted_results = THRESHOLD_SUPPRESSED) syncing into Postgres (host port 5433; 5432 clashes with native PostgreSQL) via rolling 14-day UPSERT; pg-boss daily 06:00 UTC armed. Unity Ads awaiting API key; InMobi session generation fails server-side (AUTH0_OBTAIN_TOKEN_FAILED) — verify entered key is the Reporting API Key from Account Settings, API Key tab. Settled-day alerts still to phase in.
- [ ] **v3 — Liftoff + spend.** Liftoff when Reporting API Key issues; optional Google Ads/GA4 spend-vs-revenue (ROAS) tab. ironSource Ads row → `SUNSET` from 2027-01-01.

## 6. Credentials (from original plan, unchanged)

Keys enter via secure entry only — never chat, files, or code. Identifiers (non-secret): LevelPlay App `2a40dbb35`, Publisher `708155`; Meta Property `2347780156015366`, App `1726971089029907`, Business `2656731658123064`; Unity org `sefiontech`, Game `800491927`; InMobi Account `5c4adf5ead674641a370a68f436cef17`, App `10000258580`; Liftoff Account `6b14fdb5d5196683404f678a`, App `6b15026e9f712b10b7ae5781`. Rotate in console if exposed.

## 7. Runbook

```powershell
pnpm install
docker compose up -d db        # Postgres 16 on :5432 (db: safon_ads)
pnpm --filter @safon/db db:push  # create schema (or rely on demo mode without DB)
pnpm dev                       # api :3002 + web :5173 ; DEMO_MODE=true by default
pnpm --filter @safon/mobile start  # Expo (press w/a/i, or scan QR with Expo Go)
```
Without real credentials the API serves deterministic demo data seeded around the real 2026-12-17 Meta discrepancy, so the full UI is reviewable today. Set real keys in `apps/api/.env` (see `.env.example`) and `DEMO_MODE=false` to go live per-network.
