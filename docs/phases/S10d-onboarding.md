# S10d — Onboarding, auth, capture UI

> **Owner decisions, 2026-11-30.**
> - One operator per installation. The first sign-up creates the account; sign-up is then closed.
> - No email verification.
> - No real scan after create: creating the project only saves it. Nothing runs until S08a/S08b.
> - Uploads: at most 5 MB per file and 5 files.
>
> Spec: `docs/superpowers/specs/2026-11-30-s10d-onboarding-design.md` · Plan: `docs/superpowers/plans/2026-11-30-s10d-onboarding.md`

**Owner:** agent · **Depends on:** S10a, S07, S08 · **Blocks:** S10e

Late on purpose. The wording of the extension step, the contents of the capture chain-of-thought, and what "ready to scan" actually promises are only settled after S07 and S08. Built earlier, this gets built twice.

Screens: sign up / log in (01), onboarding 1–5 (02–06), capture chain-of-thought (07), extension-required block (07), parsing progress (08).

## Read first
- `docs/01-v1-specification.html` stages 01–08
- `docs/decisions.md` — decisions 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 23
- `docs/design-brief.md` §8 screens 2–10 and the copy samples

## Tasks
- [ ] Auth: email, password, confirm. **No SSO, no social, no "or continue with"**
- [ ] Onboarding 1 — company, region, licences, product type multi-checkbox with a live active-type count. MVP (owner decision 2026-11-27): only casino and live casino can be chosen; sports betting, poker and bingo render disabled with a `soon` badge (`docs/decisions.md`, "MVP product scope")
- [ ] Onboarding 2 — website yes/no branch, optional promotions URL, document upload. **Nothing is read or parsed while the user waits**
- [ ] Onboarding 3 — up to 3 competitors, live domain chips, "ready to scan" when the domain is already known. The limit is **configuration**, not a literal
- [ ] Onboarding 4 — extension: download, install guide, **live connection detection**, non-Chrome detection, "I'll do this later" with one honest line about what will not work
- [ ] Onboarding 5 — full editable review. The CTA is the **only** thing that writes to the database, as one transaction
- [ ] Draft in local storage: 3 days, then discarded. **File references only — never credentials, never file contents**
- [ ] Capture chain-of-thought: every real operation in plain language, including skipped steps with reasons. Done / in progress / waiting / skipped
- [ ] Extension-required block: which competitor, why that site, inline download, auto-resume from where it stopped. Other competitors keep going
- [ ] Parsing progress: per-source rows, vertical count pills, skeletons

## Tests owed
- **e2e:** all four states of every screen
- **e2e:** the draft survives a closed tab, expires at 3 days, and **contains no credentials and no file contents** — assert on the stored object directly
- **e2e:** nothing is written server-side before the create click; the create is a single transaction that either fully happens or does not
- **e2e:** the chain-of-thought shows skipped steps with reasons and **contains no CSS selector** — assert on the rendered text
- **e2e:** the blocked state auto-resumes on install, from where it stopped
- **e2e:** changing product type changes the active-type count live
- **unit:** the competitor limit reads from configuration — set it to 5 in a test and assert the UI follows
- **e2e:** onboarding copy makes no promise the product does not keep. Assert against a list of forbidden claims — "daily", "within an hour", any timing promise not implemented

## Acceptance
```
pnpm verify:s10d
```

## Stop if
- Nothing open. Email verification was decided on 2026-11-30: there is none (`docs/decisions.md`, "Accounts and email verification")
