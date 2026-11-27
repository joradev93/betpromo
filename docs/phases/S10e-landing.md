# S10e — Landing page

**Owner:** agent · **Depends on:** S10b, S10c, S10d · **Blocks:** —

Dead last, deliberately. It costs almost nothing, depends on nothing technically, and its copy must describe what the product **actually does** — which is only known once the product exists.

The design brief records the previous version promising "monitoring daily" and "your first report within an hour", both untrue when written. That is the failure mode this ordering prevents.

## Read first
- `docs/design-brief.md` §8 screen 1 and §12
- `docs/01-v1-specification.html` stage 00

## Tasks
- [ ] The **only** screen where marketing aesthetics are allowed. Inside the app they remain banned
- [ ] Copy must name **casino and live casino** explicitly (MVP scope, owner decision 2026-11-27; `docs/decisions.md`, "MVP product scope"). "Betting operators" alone makes casino operators self-select out on the first screen. No sportsbook claim until sports betting ships: every claim must map to a shipped behaviour
- [ ] A sample of real parsed output, using real domains, real licences, real promotion types from the taxonomy and real rule ids
- [ ] Start free · Log in. Optionally, resume setup if a draft exists
- [ ] Static. No auth, no database call

## Tests owed
- **e2e:** renders, both CTAs route correctly, resume-setup appears only with a live draft
- **e2e:** **every claim on the page maps to a shipped behaviour.** Maintain `docs/landing-claims.md` — each claim, and the phase that implements it. The test fails on a claim with no phase
- **e2e:** the words "casino" and "live casino" both appear, and "sportsbook" does not (MVP scope, 2026-11-27)
- **unit:** no forbidden §12 pattern — no gradient, no glassmorphism, no emoji, no "magic", no casino clichés

## Acceptance
```
pnpm verify:s10e
```
