# Cascade probe — verdicts

One row per site per level. Filled by a human during **S02** (see `docs/phases/S02-cascade-probe.md`).
An agent must never write a verdict here it did not obtain from a real observation.

Levels: `list` = the promotions listing page · `item` = an individual promotion page.
Verdicts: `ssr` (content in the raw HTML) · `endpoint` (JSON from a backend call) · `browser` (neither) · `geo` (refused by country) · `?` (not yet measured).

## Targets

| Site | Level | Verdict | Endpoint / notes | Measured |
|---|---|---|---|---|
| vbet.am | list | `?` | | |
| vbet.am | item | `?` | | |
| totogaming.am | list | `?` | | |
| totogaming.am | item | `?` | | |
| adjarabet.am | list | `?` | | |
| adjarabet.am | item | `?` | | |
| _(site 4)_ | list | `?` | | |
| _(site 5)_ | list | `?` | | |

## Headline number

**Share of `list` pages fetchable server-side without a browser: — (not yet measured)**

This number decides whether unattended overnight monitoring is possible at all.
Item pages almost always re-fetch; "a new promotion appeared" is only visible from the list.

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
