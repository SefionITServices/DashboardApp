# Safon revenue dashboard — plan

Prepared 2026-12-17. Status: plan only, not built yet (owner decision).

## Why

Safon monetization is spread across LevelPlay (mediation estimate) plus each network's own dashboard (payable truth). The numbers disagree — e.g. on 2026-12-17 LevelPlay estimated Meta Bidding at $15.53 since 7 Dec while Meta's own dashboard showed ~$0 — and checking means opening five consoles. One private dashboard pulling every platform's reporting API daily fixes both problems.

## What it will show

- Estimated (LevelPlay) vs payable (network dashboard) revenue per network, side by side, with the gap visible
- Daily trend, network share, format split (Banner / Interstitial / Rewarded / Native)
- Impressions, requests, fill rate, show rate, eCPM per network and format
- History kept from day one, so trends and reconciliation build up over time
- Later, optionally: Google Ads spend/installs and GA4 users on the same page (cost vs revenue)

## APIs per platform (verified 2026-12-17)

| Platform | API | Credential | Status |
|---|---|---|---|
| LevelPlay | Reporting API — revenue/impressions by network, format, app. Auth: bearer token (24 h) from Secret Key + Refresh Token via `platform.ironsrc.com/partners/publisher/auth`; stats via mediation applications v6 stats endpoint | Secret Key + Refresh Token from LevelPlay console, My Account → API tab | Ready to copy from console |
| Meta Audience Network | Reporting API 2.0 — impressions, requests, clicks, CPM, revenue, fill/show rate, bidding requests/responses. Caveat: Meta may return no data while volume is very small | OAuth authorization, permission `read_audience_network_insights`, business onboarded to Audience Network | Needs one-time authorization |
| Unity Ads | Monetization Stats API — `monetization.api.unity.com/stats/v1/operate/organizations/{organizationId}`, fields adrequest_count / view_count / revenue_sum, groupBy placement/country/platform/game, CSV or JSON | API key from Unity Monetization dashboard, Settings → API management → Monetization Stats API Access | Ready to create in dashboard |
| InMobi | Publisher Reporting API 3.0 — `api.inmobi.com/v3.0/reporting/publisher`, metrics adRequests / adImpressions / clicks / earnings / costPerMille | API Key sent as `secretKey`, plus session auth | Already generated 2026-12-06 (emailed as password-protected PDF; value not stored anywhere) |
| Liftoff | Publisher Reporting API 2.0 | Reporting API Key | Blocked: requested 2026-12-06, still not issued as of 2026-12-17 |
| AdMob / Google Ads / GA4 (optional, spend side) | AdMob API, Google Ads API, GA4 Data API | OAuth; Google Ads also needs an approved developer token | Later phase |

Account identifiers (not secrets): LevelPlay App key `2a40dbb35`, Publisher ID 708155; Meta Property ID 2347780156015366, App ID 1726971089029907, Business ID 2656731658123064; Unity organization sefiontech, Core ID 13470011433771, Game ID 800491927; InMobi Account ID 5c4adf5ead674641a370a68f436cef17, App Key 10000258580; Liftoff Account ID 6b14fdb5d5196683404f678a, App ID 6b15026e9f712b10b7ae5781.

## Build order

1. **v1 — LevelPlay API only.** One credential pair covers the whole mediation split (Meta / UnityAds / ironSource / InMobi estimates by format). Dashboard page with daily pull and stored history.
2. **v2 — payable truth.** Add Meta, Unity Ads, and InMobi APIs; show estimated vs payable per network and flag gaps.
3. **v3 — Liftoff** when the Reporting API Key is issued (also unblocks activating Liftoff in LevelPlay). Optionally Google Ads + GA4 for spend vs revenue.

## Credential handling

- Keys enter through Muse's secure entry flow only — never pasted in chat, never written to files, memory, or code.
- The dashboard's daily pull runs on a schedule; the page itself holds no secrets.
- If a key is ever exposed, rotate it in that platform's console and re-enter via secure entry.

## Notes

- All platform reporting is UTC-based (Meta dashboard shows Pacific); the dashboard should normalize to one timezone and label it.
- LevelPlay revenue is an estimate from winning bids; network dashboards are payable truth. The dashboard must label the two clearly and never sum estimates with payable figures.
- ironSource Ads demand ends 31 Dec 2026; expect that row to go to zero and stay there.
