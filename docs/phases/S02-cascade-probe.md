# S02 — Cascade probe

**Owner:** human (**G3**, **G6**) · **Depends on:** S01 · **Blocks:** S03, S07, S08

The highest information-per-hour work in the project. Not a foundation — a measurement. Nothing built here needs to be reusable.

## The question

For each site, at **two levels** — the promotions **list** page and an **individual promotion** page — which tier of the cascade serves it?

| Tier | Meaning | Consequence |
|---|---|---|
| `ssr` | promotion content is in the raw HTTP response | server re-fetches with a plain request. Cheapest |
| `endpoint` | a backend call returns JSON | server calls the endpoint. Cheapest **and** most accurate — named fields, and a count |
| `browser` | neither | needs a real browser. Last tier |
| `geo` | refused by IP country | not a scraping problem. See G6 |

## Read first
- `fixtures/probe/verdicts.md` — including the prior observations already recorded there
- `docs/04-build-plan.html` § S2

## Tasks — human
- [ ] Resolve **G6** first. Two of the three named targets refuse requests from outside the country. Without egress from an allowed country nothing below can be measured
- [ ] For each of 5 sites: find the promotions list page, open DevTools → Network, reload, and record what actually serves the promotion data
- [ ] Do the same for one individual promotion page per site
- [ ] For every endpoint found, try it from a server with a plain request. Record whether it needs a signature, a cookie or a short-lived token
- [ ] Distinguish carefully: **JSON containing named promotion fields** vs **JSON containing a blob of HTML**. They are different tiers and the difference decides how much of S03 needs a model at all
- [ ] Space requests out over time. A burst measures the rate limiter, not readability
- [ ] Fill in `fixtures/probe/verdicts.md`, including the headline number

## Headline number

**Share of `list` pages fetchable server-side without a browser.**

Item pages almost always re-fetch. "A new promotion appeared" is only ever visible from the list. This number decides whether unattended overnight monitoring is possible at all.

## Tasks — agent
- [ ] Nothing until the verdicts table is filled in
- [ ] Afterwards: a throwaway script that re-fetches each recorded endpoint or SSR URL from the server and reports success. Not production code

## Acceptance
```
pnpm verify:s02
```
Passes when: `fixtures/probe/verdicts.md` has no `?` left, the headline number is a number, and the re-fetch script confirms every verdict marked `ssr` or `endpoint` actually works from a server.

## What the result decides
- Mostly `ssr`/`endpoint` → S08 is an HTTP fetcher, and the overnight product works. Risk drops sharply
- Mostly `browser` → the overnight run needs a browser after all, and that decision gets made **then, on the number** — not now, on a guess
- Mostly `geo` → the problem is egress, not scraping. Deterministic and cheap, but it must be solved

## Stop if
- You are an agent. This phase is a human's. Do not fabricate a verdict, do not infer one from a page you fetched, and never record a mocked response as an observation.
