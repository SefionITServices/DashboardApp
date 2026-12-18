# Safon Ad Performance Dashboard — Design Brief for Google Stitch

> Hand this whole file to Google Stitch (web + mobile). It describes the real, built application:
> screens, fields, states, copy, data semantics, and the design system's non-negotiable rules.
> Status: live product spec · 2026-12-18 · Workspace: `D:\project\Ad performance Dashboard`

---

## 1. Product in one paragraph

**Safon Ad Performance Dashboard** is a private revenue-operations tool for a mobile game publisher. Ad monetization is spread across a mediation platform (**LevelPlay**) and several ad-network dashboards (**Meta Audience Network, Unity Ads, InMobi, Liftoff, ironSource Ads**). The numbers disagree — LevelPlay *estimates* winning-bid revenue, networks report what they will *actually pay* (payable truth). This dashboard pulls both daily, stores history in Postgres, and shows them **side by side without ever summing them**, making the reconciliation gap visible and explainable. It also tracks spend (Google Ads + GA4, optional), funnel metrics (fill / show / eCPM), alerts, API credentials, and users. Stack: React 19.3 (web) + Expo SDK 58 (mobile) + Hono API + PostgreSQL.

### Who uses it
- **Admin / owner** (primary): logs in daily, checks reconciliation, enters API keys in Settings, manages users.
- **Team member (role `user`)**: view-only access to the Revenue Dashboard.

---

## 2. Design direction — anti-"AI slop" rules (NON-NEGOTIABLE)

The current product follows a **financial-terminal / editorial-ledger** aesthetic: Stripe, Linear, Baremetrics, Bloomberg. Stitch must **keep** this direction and make it *better*, not generic.

**Required**
- Warm paper background `#FAFAF9`, white surfaces, thin hairlines `#E7E5E4`, near-black ink `#18181B`.
- Typographic hierarchy and data density carry the design. Numbers are the hero.
- `font-variant-numeric: tabular-nums` on every figure so decimals align vertically.
- One accent language, semantic only:
  - **Payable truth** = deep green `#047857`, **solid** line/emphasis
  - **LevelPlay estimate** = slate `#64748B`, **dashed** line / muted
  - **Bad / critical** = `#B91C1C`, **Warn** = `#B45309`
- Ledger vocabulary must stay explicit: "Payable truth", "LevelPlay estimate", "Estimate-only", "Reconciliation delta".
- Missing data is `—` (em dash), never `$0.00`.
- Sharp, purposeful geometry: small radii (6–12 px), hairline borders, minimal shadow. Flat surfaces.

**Banned**
- Purple/cyan/neon gradients, glassmorphism/blur, glowing borders, floating 3D blobs.
- Decorative icon cards for KPIs, emoji, rainbow series, donut/pie charts.
- Oversized rounded "dashboard template" cards (radius ≥ 20 px) and drop-shadow soup.
- Any total that mixes estimate + payable into one number.
- AI-illustration hero images or stock photos.

---

## 3. Design tokens (implement exactly)

| Token | Value | Use |
|---|---|---|
| `paper` | `#FAFAF9` | page background |
| `surface` | `#FFFFFF` | panels/tables |
| `ink` | `#18181B` | primary text, active pill bg |
| `inkMuted` | `#57534E` | secondary text |
| `inkFaint` | `#A8A29E` | labels/tertiary |
| `hairline` | `#E7E5E4` | borders, dividers |
| `hairlineStrong` | `#D6D3D1` | axis lines, dashed placeholders |
| `payable` | `#047857` (+ soft `#ECFDF5`) | payable ledger |
| `estimate` | `#64748B` (+ soft `#F1F5F9`) | estimate ledger |
| `bad` | `#B91C1C` (+ soft `#FEF2F2`) | alerts, variance ≥ 25% |
| `warn` | `#B45309` (+ soft `#FFFBEB`) | alerts, variance ≥ 10%, provisional |
| `radius` | sm 6 · md 8 · lg 12 px | corners |
| `space` | 4 / 8 / 12 / 16 / 24 / 32 px | spacing scale |
| font | Inter / system sans | single family; heavy tabular use |
| variance thresholds | warn **10%**, bad **25%** (SETTLED days only) | delta coloring |

Semantic states (badges/pills):
`OK` → "Synced" (green) · `THRESHOLD_SUPPRESSED` → "Below reporting threshold" (amber) · `PENDING_CREDENTIALS` → "API key pending" (amber) · `SYNC_ERROR` → "Sync error" (neutral/red) · `SUNSET` → "Demand ended 31 Dec 2026" (stone) · `VERIFIED_ZERO` → "Verified $0".
Day maturity: `SETTLED` (neutral) · `PROVISIONAL` (amber) · `LIVE` → "Live today" (red-soft).

---

## 4. Information architecture

### Web (desktop-first, max content width 1240 px)
- **Sticky top navigation banner** (border-bottom 2 px ink, paper bg):
  - Left: brand `Safon` + small caps `AD PERFORMANCE`
  - Nav buttons (pill tabs): **Revenue Dashboard** · **Settings** (Settings only for admins)
  - Right: `user@email · role` and **Log out** pill button
- **Login screen** (no chrome): centered card, max 380 px.
  - Normal mode: "Sign in", Email, Password, "Sign in" button.
  - Setup mode (fresh server, zero users): "Create the admin account", Email, Password, Confirm password, button "Create account & sign in".
  - Small footnote: "Private dashboard. API keys live only on the server."
- **Revenue Dashboard** (`#/revenue`)
- **Settings** (`#/settings`) with sub-tabs: **API Keys** · **Users** · **Security**

### Mobile (Expo, iOS/Android — view-only companion)
- Login screen (email + password, "Sign in")
- Dashboard screen: compact dual-ledger strip, full-width "By network" cards, range pills `7D 14D 30D MTD`, email + Log out in header.

---

## 5. Web screen specs (build these in Stitch)

### 5.1 Navigation banner
Sticky, 56–60 px tall, hairline → strong bottom border. Left brand. Nav pills: active = ink background, white text; inactive = muted text, hover stone-100. Right side: email + role text, outlined "Log out" pill with logout icon. Mobile/tablet: hide email text, keep nav pills and logout.

### 5.2 Revenue Dashboard — block order (top → bottom)

1. **Page title block**: H1 "Monetization revenue" (24 px semibold). Subline muted: "LevelPlay mediation estimates vs network-dashboard payable truth."

2. **Control bar** (wraps on smaller screens):
   - Range segmented pills: `7D` `14D` `30D` `MTD` (active ink/white, rounded-full, ring hairline).
   - App select: "All apps" / "Safon".
   - Custom dates: `From [date]` `To [date]` + **Apply** button (active state "Apply ✓" in ink), **Reset** link when custom active.
   - Text: "All dates **UTC** · 2026-12-05 → 2026-12-18".
   - Status pills: "Demo data" amber pill with warning icon (demo mode only); "N/N sources synced · HH:MM UTC" hairline pill.
   - Buttons: **Refresh** (rotate icon when fetching), **Daily CSV**, **Reconciliation CSV** (download icons), "Updating…" faint text while fetching.

3. **Alert banner** (conditional stack; each: hairline border + 4 px left accent border, icon, bold title 13 px, muted 12 px detail, dismiss ×):
   - `bad`: e.g. **"InMobi: no synced rows"** — "Connector error or missing credentials — check Settings → Test connection, then Run sync now." (red-soft bg)
   - variance `warn`/`bad`: e.g. "Unity Ads: settled estimate/payable gap 27.4%"
   - `info`: e.g. **"Meta Audience Network: payable below reporting threshold"** — "Revenue is being omitted by the network at current volume (shown as —, never $0). Estimates remain visible."
   - stale sync: "Daily sync may have missed a run".
   - Demo shown live: bad InMobi alert + info Meta threshold alert.

4. **Dual-ledger KPI strip** — ONE bordered white panel divided into 4 cells (not 4 floating cards):
   | Cell | Label (11 px caps) | Value (26 px semibold tabular) | Caption (+ optional comparison line) |
   |---|---|---|---|
   | 1 | **PAYABLE TRUTH** (payable green) | `$667.26` (or `—`) | "What networks will actually pay · matched networks" + "vs prev period +4.2%" |
   | 2 | **LEVELPLAY ESTIMATE** (slate) | `$718.61` (slate) | "Same matched subset, mediation estimate" + comparison |
   | 3 | **RECONCILIATION DELTA** (faint caps) | `+$51.35` + `7.7%` (15 px) colored warn/bad when ≥10/25% | "Estimate − payable · alerts fire on settled days only" |
   | 4 | **ESTIMATE-ONLY** | `$15.65` | "No payable counterpart yet (Liftoff pending, sunset) · 842 impressions" + comparison |

5. **Spend vs revenue** panel (collapsible/compact):
   - Connected: 5 metrics — **Ad spend**, **ROAS (payable ÷ spend)** e.g. `1.04×`, **Conversions** + cost/conv, **GA4 users**, **CPC** + clicks/impressions. Micro-copy: "ROAS uses payable truth only — never estimates."
   - Not connected: dashed-border quiet panel, title "Spend vs revenue", text "Not connected yet. Add Google Ads + GA4 credentials under Settings → API Keys, then Run sync…"

6. **Daily revenue — payable vs estimate** (composed chart, 280 px tall):
   - Solid green line = payable; dashed slate line = estimate (all networks). Light green area fill under payable (7% opacity).
   - Shaded neutral background zone over provisional days (today + yesterday).
   - Legend row top-right with line swatches.
   - Y axis `$0…$40`, X axis dates ("Dec 5"), dashed horizontal grid only.
   - Footnote explaining: dashed = all-network LevelPlay estimate; settled days (T−2 and older) actionable; shaded = still settling; ledgers never added together.

7. **Daily revenue** table (max-height ~420 px scroll, sticky header, newest first):
   Columns: **Date (UTC)** (e.g. "Thu, Dec 17, 2026") · **Payable** (right) · **Estimated** (right, slate) · **Delta** (right, colored) · **Delta %** (right, colored) · **Status** (maturity pill: Settled / Provisional / Live today).
   Footer row **Range total** (bold) + footnote: "Estimated includes every network's LevelPlay figure… Delta computed on matched subset only; '—' when no payable known; suppression never $0."

8. **Two-column row**:
   - Left: **Reconciliation by network** table:
     Columns: Network (chevron expand toggle) · Payable (right, semibold) · Estimate (right, slate) · Variance (signed $ + (%), tiny 3 px inline bar scaled to max |variance|, colored) · Impressions · Fill % · Payable eCPM · Status badge.
     Rows sorted by payable (or estimate if null) desc: Meta Audience Network, Unity Ads, InMobi, Liftoff (Vungle), ironSource Ads.
     Expandable row → 4 format sub-rows: Banner / Interstitial / Rewarded / Native with payable, estimate, delta, impressions.
     Footer: **Matched networks total** + estimate-only note.
   - Right (300 px): **Sync health** panel: subtitle "Daily pull 06:00 UTC · 14-day rolling lookback", list per network with status dot (green OK, amber pending/threshold, stone error) + detail line + "Last sync 2026-12-18 11:16 UTC".

9. **Network performance — fill, show & eCPM** table:
   Columns: Network · Impressions · Requests · Filled · **Fill %** · **Show %** · Clicks · Payable eCPM (green) · Estimate eCPM (slate). Footnote explaining fill/show definitions and `—` policy.

10. **Footnote section**: "How to read this: …" paragraph (two ledgers, missing `—`, Meta Pacific-time note, ironSource ends 31 Dec 2026) + data source line ("Live data. Amounts in USD, dates in UTC. Manage credentials in Settings (admins only)." or demo line).

### 5.3 Settings (admin) — `#/settings`
- Title "Settings" + subline "API credentials, users, and your account security — administrators only."
- Sub-tab bar (API Keys · Users · Security), same pill style as nav.
- **API Keys tab**: panel titled "Network API credentials" (shield icon). Intro explaining keys stored server-only, browser only shows Set/Not set, Save = instant effect. 
  Credential cards grid (2 cols) — each card: key icon + **Label** (e.g. "LevelPlay Secret Key", "Meta Access Token", "Unity Ads API Key", "InMobi Reporting API Key", "Google Ads Customer ID"…), right badge **"Set (64 chars)"** green OR **"Not set"** amber; hint line; password-style input "Paste a new value to replace…" (or "Paste API key…") + **Save** (ink) + **Test** (outlined, plug icon, spinner while testing; result line ✓ "Connected — N rows in last 3 days" green or ✗ error red). Saved toast line under input.
  Bottom bar: **Run sync now (14-day lookback)** primary button + result text.
- **Users tab**: Users table — Email (with "(you)" tag) · Role · Status (Active green / Disabled red) · Last login (YYYY-MM-DD HH:MM) · Actions ("Make admin/user", "Disable/Enable" outline buttons). Below: **Add a user** panel — Email, Temporary password (min 8), Role select (User (view only) / Admin), **Create user** button, faint helper text about sharing securely.
- **Security tab**: "Your password" panel — Current password, New password (min 8), **Update password** button, helper text.

### 5.4 Login (`/` when logged out)
Centered column on paper, bordered white card, no nav. Setup variant title "Create the admin account". Inline error text in red ("Invalid email or password."). Muted helper typeset. Consider a subtle typographic wordmark above (current: "SAFON · REVENUE OPERATIONS" kicker, 11 px, letterspaced caps).

### 5.5 Mobile (Expo / React Native) screens
1. **Login**: same kicker + "Sign in" title + subline; card with EMAIL / PASSWORD labels, inputs, dark full-width "Sign in" button; error text; footnote that first admin is created from the web login page.
2. **Dashboard**: header row (kicker, "Ad revenue reconciliation", subline "Payable truth vs LevelPlay estimate · USD · UTC", right **Log out** pill); user email line; range pills; stacked 3-cell **strip** (Payable truth, LevelPlay estimate, Delta (est − payable) with estimate-only note); **By network** section: one card per network — name + state label ("Synced", "Below threshold", "API key pending", "Ended 31 Dec 2026"), two columns PAYABLE / ESTIMATE values, 4 px variance bar, "Delta +$x (x%)" colored; footnote. Loading: centered spinner in green. Error: red-soft block with API unreachable text.
   Stitch may also propose a mobile **Settings view** (future): API key status cards (no raw keys), sync trigger, account/logout — keep same visual language.

---

## 6. Critical data semantics (the design must express these)

1. **Two ledgers, never summed.** LevelPlay = *estimate*; network dashboards = *payable truth*. Every total is labelled by ledger.
2. **Missing is not zero.** Payable may be `null` because of: `THRESHOLD_SUPPRESSED` (network omits low-volume revenue, e.g. Meta today), `PENDING_CREDENTIALS` (Liftoff key not issued), `SUNSET` (ironSource Ads demand ended 31 Dec 2026), `SYNC_ERROR`. Always render `—` and the state badge; never `$0.00`.
3. **Matched vs all-network estimates.** Chart & Daily table "Estimated" column = all-network LevelPlay estimate (so totals like `$15.65` of estimate-only are visible daily). Range total Delta uses the *matched subset only* (networks with known payable) and shows `—` when no payable exists.
4. **Maturity.** `Live today` (still settling), `Provisional` (yesterday), `Settled` (T−2 and older). Only settled-day variance triggers alerts (warn ≥ 10 %, bad ≥ 25 %).
5. **Meta caveat.** Meta reports in Pacific Time; lower volume days may have no rows. The 7-day view absorbs boundary jitter. Label dates UTC.
6. **ironSource Ads sunset.** Demand ends 31 Dec 2026 — row expected to go to zero and stay at `SUNSET`.
7. **ROAS** = payable revenue ÷ Google Ads spend (never estimate ÷ spend).
8. **Variance color** = |variancePct| against 10 % / 25 % thresholds; `—` neutral when unknown.

Live example values (from the real database, Dec 5–18 2026 range): Payable `—` (matched set empty today since Meta suppressed), Estimate matched `$0.00`, Estimate-only `$15.65`, Meta estimate `$15.52` (630 imp), Meta payable suppressed (`—`), Meta funnel: 636 impressions · 1,776 requests · 1,762 filled · Fill 35.8 % · Show 36.1 % · 7 clicks; Unity estimate `$0.13`; ironSource `$0.00`; InMobi error; Liftoff pending.

---

## 7. Component inventory

Segmented pill control · app dropdown · date inputs (From/To) · Apply/Reset · status pill · alert banner (3 levels) · KPI ledger cell · composed dual-ledger line chart with provisional shaded zone + tooltip · dense data table with sticky header + collapsible sub-rows + footer totals + inline micro-bar · variance cell (signed $ + % + 3 px bar) · state badge · sync-health list item with status dot · credential card (set/not-set badge, masked input, Save, Test with inline result) · user row actions · password form · CSV export buttons · spinner · empty state ("No daily rows in this range yet — run a sync from Settings.") · error banner with Retry.

## 8. Formatting rules

- Money: `$1,234.56` (2 dp) except estimate-only summary uses `$16` style rounding where specified. Signed: `+$51.35`, `-$4.20`. Percent: 1 decimal `7.7%`, signed `+4.2%`. Counts: grouped `1,776`. Date display: `Thu, Dec 17, 2026` in tables; ISO `YYYY-MM-DD` in controls and sync times `YYYY-MM-DD HH:MM UTC`.
- Currency USD, timezone UTC, language en-US.

## 9. Accessibility & responsiveness

- WCAG AA contrast (ink on paper 14:1; green `#047857` on white ≥ 4.5:1 for figures; do not rely on color alone — pair delta colors with sign and labels).
- All controls keyboard reachable, visible focus ring, `aria-current` on nav, `role="tablist"`/`tab` on segmented controls, `aria-expanded` on expandable rows, `role="alert"` on critical alerts, labels on all inputs.
- Breakpoints: ≥ 1240 max content; KPI strip 4→2 cols below lg; reconciliation/sync-health row stacks below xl; tables horizontally scroll inside panel on narrow screens; nav wraps.
- Respect `prefers-reduced-motion`; loading uses spinners/skeleton-free "Updating…" text, keeping prior data visible.

## 10. Implementation constraints (for handoff)

- Web: React 19.3 + Vite + Tailwind CSS v4 (theme tokens above via `@theme`), Recharts 3, TanStack Query, lucide-react icons. Routes via hash (`#/revenue`, `#/settings`, `#/users` → Settings users tab).
- Mobile: Expo SDK 58 (React Native 0.88, React 19.3), StyleSheet, React Native Safe Area, AsyncStorage token.
- Aesthetic may be refined (type scale, spacing rhythm, micro-interactions ≤ 150 ms, better empty/error states, refined mobile cards) but tokens, hierarchy, semantics, and copy policy (never mix ledgers, `—` not `$0`, labels) must not change.

## 11. What Stitch should produce

**Web (desktop 1440):**
1. Login — sign in state
2. Login — first-run "Create the admin account" state
3. Revenue Dashboard — live state with alerts + all panels populated (use live example numbers above; Meta "Below reporting threshold", InMobi error alert, estimate-only $15.65, spend not connected)
4. Revenue Dashboard — state with matched payable + gaps (demo data variant: Payable $667.26 / Estimate $718.61 / Delta +$51.35 7.7%) incl. expanded format rows
5. Settings — API Keys tab (mix of Set / Not set cards, one Test success, one Test error)
6. Settings — Users tab (3 users: admin "(you)", normal user, disabled user) + Add user form
7. Settings — Security tab

**Mobile (390 × 844):**
8. Login
9. Dashboard with live data, 14D active (strip + 5 network cards: Meta below threshold, Unity synced, InMobi error, Liftoff key pending, ironSource synced; estimate-only note)
10. Loading / API-unreachable error state

**Paste-ready Stitch prompt**
> Design a private ad-revenue reconciliation dashboard called "Safon Ad Performance". Aesthetic: financial ledger / Stripe / Linear / Bloomberg — warm paper #FAFAF9 background, white panels with 1px #E7E5E4 hairlines, near-black #18181B ink, no gradients, no glass, no shadows beyond hairlines, 6–12px radii, Inter, tabular numerals on every figure. Semantic colors only: payable truth = solid deep green #047857, LevelPlay estimate = slate #64748B dashed, critical #B91C1C, warn #B45309. Never sum estimate and payable: show them side by side, label every total. Missing data shows an em dash — never $0.00. Web screens: sticky top nav (Safon brand · "Revenue Dashboard" · "Settings" · email + Log out); Login (also a first-run "Create the admin account" variant); Revenue Dashboard with alert banners → 4-cell dual-ledger KPI strip (Payable truth, LevelPlay estimate, Reconciliation delta, Estimate-only) → compact Spend vs revenue panel ("Not connected yet") → dual-line chart (solid green payable, dashed slate estimate, shaded provisional zone for today/yesterday) → Daily revenue table (date, payable, estimated, delta, delta %, status pill Settled/Provisional/Live today, range-total footer) → Reconciliation by network table (expandable Banner/Interstitial/Rewarded/Native sub-rows, inline variance micro-bars, status badges like "Below reporting threshold", "API key pending") beside a Sync health panel → Network performance table (impressions, requests, filled, fill %, show %, clicks, payable eCPM, estimate eCPM) → footnote "How to read this". Settings screen with 3 pill tabs: API Keys (2-col credential cards with green "Set (64 chars)" / amber "Not set" badges, masked input, Save, Test button with ✓ "Connected — 41 rows in last 3 days" or ✗ error), Users (table + add user form), Security (change password). Mobile (Expo): login screen and dashboard as header + range pills + 3-cell ledger strip + stacked network cards with payable/estimate columns, 4px variance bar and delta text. Keep dense, editorial, honest, zero decoration.

---

## 12. Out of scope / roadmap mentions

Not yet in UI, do not invent screens for: two-factor auth, audit-log viewer, email/Telegram alert delivery, multi-app switcher beyond "All apps / Safon", Google Ads live values (show the "Not connected" placeholder state), push notifications. Mobile is view-only in this version.
