# Cascade probe — verdicts

One row per site per level. Filled during **S02** (see `docs/phases/S02-cascade-probe.md`).
An agent must never write a verdict here it did not obtain from a real observation.

Levels: `list` = the promotions listing page · `item` = an individual promotion page.
Verdicts: `ssr` (content in the raw HTML) · `endpoint` (JSON from a backend call) · `browser` (neither) · `geo` (refused by country) · `?` (not yet measured).

**How measured (2026-11-14):** an agent drove the owner's Chrome (DevTools network data and page
scripts) and repeated every candidate request with `curl` from the owner's Mac in Armenia — no
browser, no cookies, no tokens, default `curl` user agent, requests spaced several seconds apart.
The owner confirmed every verdict. Stake was measured through the owner's US VPN (see notes).
The machine-readable request list for the re-fetch check is `fixtures/probe/requests.json`.

## Targets

| Site | Level | Verdict | Endpoint / notes | Measured |
|---|---|---|---|---|
| vbet.am | list | `endpoint` | `GET https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions?paginate=1&limit=100&use_webp=1&platform=0&exclude=content&with_meta=1&country=AM`. JSON with named fields (`id`, `title`, `endDate`, `optIn`, `showTo`, …); 57 of `total` 59 in one call (the app uses `limit=30` and loads more on scroll). No cookie, token or signature. The raw HTML is an empty SPA shell. | 2026-11-14 |
| vbet.am | item | `endpoint` | `GET https://go-cms.vbet.am/api/public/v1/arm/partners/1/promotions/{id}?use_webp=1&platform=0&with_meta=1&country=AM`. Named `title`, `endDate`; the terms are **HTML inside JSON** (`content`). Plain request works. Raw HTML is the SPA shell. | 2026-11-14 |
| totogaming.am | list | `endpoint` | `POST https://totogaming.am/NewsPromo/GetData`, form body `CategoryId=0&Page=N&TakeCount=12&Type=1`, paginated by `HasNext`. JSON with named fields (`Title`, `Url`, `Categories`, `StartDate`, `EndDate`); `ShortDescription` and `Content` are HTML. 21 promotions over 2 pages. No cookie needed. The raw HTML has the menu but no cards. | 2026-11-14 |
| totogaming.am | item | `ssr` | `https://totogaming.am/hy/sections/promotion/cashbacksport` — full terms in the raw HTML. | 2026-11-14 |
| adjarabet.am | list | `endpoint` | `POST https://api-gw.adjarabet.am/k8s/promotion`, JSON body `{"categoryId":7,"language":"en"}` (7 = All). JSON with named fields (`title`, `description`, `route`, `promoType`, …); 4 promotions. `GET` returns 404. Works without the cookie and `x-api-version` header the app sends. The drawer cards are not in the raw HTML. | 2026-11-14 |
| adjarabet.am | item | `ssr` | `https://promos.www.adjarabet.am/turbo-start/?lang=en&device=desktop` (the iframe page) — terms in the raw HTML. | 2026-11-14 |
| meccabingo.com | list | `ssr` | `https://www.meccabingo.com/promotions` — promotion titles in the raw HTML (11 MB page). | 2026-11-14 |
| meccabingo.com | item | `ssr` | `https://www.meccabingo.com/promotions/mb-bingoblizzard-lo` — terms, including the promotion period, in the raw HTML. | 2026-11-14 |
| daznbet.fr | list | `ssr` | `https://www.daznbet.fr/promotions` — cards are in the raw HTML (Next.js payload) as **images only**, each with a page id (`link: 90`); the id → path table (`90` → `/multiboost`) is in the same HTML. No promotion text on the list. | 2026-11-14 |
| daznbet.fr | item | `ssr` | `https://www.daznbet.fr/offre-de-bienvenue` — terms in the raw HTML. | 2026-11-14 |
| stake.com | list | `browser` | `https://stake.com/promotions`: a plain request gets **HTTP 403, Cloudflare challenge** ("Just a moment"). In a real browser, after the owner passed "Verify you are human", the HTML itself holds the promotions (server-rendered; one small GraphQL call only). The GraphQL endpoint was not tested from outside the browser. Measured through a US VPN. | 2026-11-14 |

Stake's item page was not measured (Cloudflare challenge plus the network blocks below); the five
other sites cover both levels.

## Headline number

**Share of `list` pages fetchable server-side without a browser: 5 of 6 = 83%**

This number decides whether unattended overnight monitoring is possible at all.
Item pages almost always re-fetch; "a new promotion appeared" is only visible from the list.

## Network observations — 2026-11-14 (for G6)

| Site | Observation |
|---|---|
| stake.com | From the owner's network in Armenia, DNS resolves `stake.com` to `91.221.229.204`, which serves a self-signed certificate; Chrome shows "Privacy error". Through DNS over HTTPS the request reaches Cloudflare (then 403, above). From a US IP, Stake shows a "restricted region" notice over the page. |
| daznbet.fr | From a US IP, Cloudflare answers "Sorry, you have been blocked" — to `curl` and to Chrome alike. From Armenia it serves normally. |
| totogaming.am, adjarabet.am | Served normally from Armenia (see the prior observation for requests from outside the country). |

**What this adds:** blocks come from the site (by IP country) **and** from the network the
request leaves from (national DNS blocking). Allowed countries differ per site: daznbet refuses a
US IP, the Armenian sites refuse non-Armenian IPs, and Armenia's network blocks Stake. A single
egress country cannot serve every competitor; the fetcher needs egress (IP country and DNS)
chosen per competitor.

---

## Prior observations — 2026-08-25, before S02

Not a substitute for the probe. Recorded so the probe starts from something.

| Site | Observation | What it implies |
|---|---|---|
| `www.vbet.am/hy/` | Raw HTML is an empty SPA shell — body contains only "You need to enable JavaScript to run this app". A registration bonus appears in meta tags; no promotion content and no promotions-page link in the HTML. | `list` is **not `ssr`**. Cascade must resolve to `endpoint` or `browser`. Endpoint discovery is the first thing to do in DevTools. |
| `totogaming.am/hy` | **HTTP 451** from outside the country. | `geo`. Not a bot-detection problem. Needs egress from an allowed country before it can be classified at all. |
| `www.adjarabet.am/hy` | Served an interstitial: "Website is not available… cannot detect which country you are trying to access from". | `geo`. Same as above. |

### What this already changes

1. **Geography is a risk class that appears in no design document.** Two of three targets refuse server-side requests outright on the basis of IP country. No amount of manifest quality fixes that. It is, however, deterministic and cheap to solve — a regional egress route — unlike antibot fingerprinting. Raised as **G6** in `docs/HUMAN-GATES.md`.

2. **It is an independent argument for the extension.** The extension runs on the operator's machine, inside the country, in a real session. For geo-gated sites that is not a convenience, it is the only path — a different and stronger argument than the bot-detection one in stage 07 of the specification.

3. **The SSR tier may be thin in this market.** One data point, but a modern SPA betting site with no server-rendered promotions is the pattern to expect. If the probe confirms it, the cascade in practice is `endpoint` → `browser`, and `endpoint` discovery becomes the highest-value part of reconnaissance.
