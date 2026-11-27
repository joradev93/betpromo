# Human gates

Everything in this project that an agent **cannot** do, with what is needed instead.

An agent reaching one of these stops and writes a `blocked` entry in `PROGRESS.md`.
It does not simulate, mock or invent its way past them.

---

## G1 — Fixture ground truth · blocks S01, and therefore S03 and S04

**What:** for each page in `fixtures/`, a hand-written `expected.json` saying which promotions are on that page, of which type and vertical, with which field values.

**Why a human:** this is the truth the accuracy tests are measured against. An agent that writes both the answer key and the code being graded is not measuring anything.

**Needed:** roughly 12–15 pages, ≥5 operators, all 6 verticals, all 7 page patterns, ≥3 protected sites. Expect several hours of careful work. This is the single most valuable human input in the project.

**Cheaper if it comes to that:** cut the number of operators, never the number of verticals. A missing operator is a smaller sample; a missing vertical is a hole in the measurement.

**Status 2026-11-13:** pages captured (28 fixtures, 6 operators, all 6 verticals, 6 of 7 page patterns — login-required not covered). No gambling-promotions expert was available, so at the owner's request the `expected.json` files are **AI-drafted, not expert-reviewed**. See `fixtures/PROVENANCE.md`. G1 is only fully met once a domain expert reviews them.

---

## G2 — Component boundary ruleset · blocks S03

**What:** written rules for where one component ends and the next begins.

**Why a human:** it is a product judgement, and it is the single thing that will make identical pages diff differently between runs. `docs/decisions.md` settles three cases; the rest come out of the corpus.

**Needed:** the agent drafts the ruleset from the corpus during S01. A human ratifies it before S03 starts.

**Status 2026-11-13:** ratified by the project owner, item by item. The proposals were AI-drafted from the corpus; no gambling-promotions expert has reviewed them. See `docs/component-boundaries.md` and `docs/taxonomy-changes.md`.

---

## G3 — Cascade probe on real sites · blocks S02, and therefore S07 and S08

**What:** open DevTools on real competitor sites and classify, for the promotions list page and for an individual promotion page: SSR / endpoint / browser-only. Check whether found endpoints replay from a server with a plain request.

**Why a human:** it requires a real browser, real network inspection and judgement about what is being looked at. It also requires being in an allowed country — see G6.

**Needed:** 5 sites × 2 levels. Record verdicts in `fixtures/probe/verdicts.md`.

**Status 2026-11-14:** done. 6 sites measured from the owner's Mac in Armenia (an agent drove the owner's Chrome and repeated each request with `curl`; the owner passed the one human check and confirmed every verdict). 5 sites at both levels plus stake.com list. Headline: 5 of 6 list pages fetchable without a browser.

---

## G4 — Extension against real sites · blocks S07

**What:** install the extension in real Chrome, run reconnaissance against protected sites, confirm the manifest it produces is correct.

**Why a human:** browser install, real sites, real sessions.

---

## G5 — Compliance review · blocks the UKGC/MGA ruleset going live, blocks nothing else

**What:** review of the 22 cited rules by a qualified gambling compliance professional.

**Why a human:** it is a legal opinion. `CLAUDE.md` forbids the agent having one.

**Not on the critical path.** The engine ships with `jurisdiction: internal` — the operator's own rules, their values, their authority. The UKGC/MGA ruleset is loaded as data with `status: pending` and stays dark until signed off. **The build never waits on this.**

Open inside it, and explicitly not to be guessed: where poker sits among UKGC's four product categories; whether live casino is a separate category; whether the 10x cap applies per component or per offer; MGA severity levels; verbatim consolidated LCCP text.

---

## G6 — Network egress from an allowed country · blocks S02, S08b

**What:** a route to the target sites from an IP the site will serve.

**Why:** first measurement, 2026-08-25 — see `fixtures/probe/verdicts.md`. Two of three named Armenian target sites refuse requests from outside the country outright (HTTP 451, "cannot detect which country you are trying to access from"). This is **geography, not bot detection**, and no manifest quality fixes it.

**Needed:** a decision from the human — regional egress (VPS or proxy in an allowed country) for the server-side fetcher, or accept that in-country sites are extension-only. Cheap and deterministic to solve, unlike antibot fingerprinting, but it must be solved before S08 can be measured honestly.

**Status 2026-11-14:** resolved for S02 (the probe ran from Armenia). Still open for S08. The probe showed that allowed countries differ per site (daznbet.fr refuses a US IP; the Armenian sites refuse non-Armenian IPs) and that the egress network itself can block (Armenian DNS blocks stake.com). Egress — IP country and DNS — must be configurable per competitor, not one route for all. See `fixtures/probe/verdicts.md`, "Network observations".

**Status 2026-11-16:** skipped until the owner decides (owner decision). During development the
owner is the only user, and fetching runs from the owner's own machine and network; no paid
egress is planned. S08 was split: S08 builds the fetcher with a per-competitor egress setting
(only `direct` implemented) and tests it against a local fixture server; the 7 nightly runs on
real sites moved to S08b, which is `pending` and is the only phase G6 blocks now.

---

## G7 — Ratified thresholds · blocks marking S03b, S04, S07, S08 done

**What:** the acceptance numbers in `docs/05-execution-plan.md` are a proposal, not a decision.

**Why a human:** an agent that can move a threshold has no threshold.

**Needed:** confirm or change each number once, before the phase that is gated by it starts. After that they are frozen and the agent may never touch them.

**Status 2026-11-14:** S03 and S04 thresholds confirmed by the owner as proposed, plus a rule that every correction to the AI-drafted ground truth needs the owner's approval (`docs/05-execution-plan.md`). S07, S08 and e2e are still open.

**Status 2026-11-16:** S07 thresholds confirmed by the owner as proposed, with item-page coverage set at 100% (`docs/05-execution-plan.md`).

**Status 2026-11-16:** S08 and S08b confirmed by the owner (S08: zero browser launches for `ssr`
and `endpoint`, a new promotion appears in the following run; S08b: 7 consecutive unattended
nightly runs against the 4 corpus sites).

---

## G8 — Chrome Web Store and enterprise distribution · blocks nothing, has lead time

**What:** developer account, permission justification, listing; and documenting the `ExtensionInstallForcelist` path for a licensed operator's IT.

**Why a human:** an account, a fee, a review queue.

**Start on day zero.** It is not on the critical path, but the queue is not yours to control.

---

## G9 — Market and jurisdiction confirmation · affects S06 scope

**What:** confirm who the customers are.

**Why it matters:** the compliance ruleset covers UKGC and MGA. The three named test sites are Armenian operators, and Armenia is neither. If the target customer is Armenian, the shipped regulatory ruleset is the wrong jurisdiction and the internal-rules path becomes the whole compliance product rather than a fallback.

**Needed:** a one-line answer. Are the Armenian sites test fixtures of convenience, or is that the market?

**Status 2026-11-27:** answered by the owner. The market is global, not Armenian; the Armenian
sites are test fixtures. The UKGC and MGA rulesets stay in scope. Same day, owner decision:
compliance checks only the operator's own promotions, never a competitor's (`docs/decisions.md`,
"Compliance scope").

---

## G10 — Logic taxonomy · blocks S03 (restarted)

**What:** promotions are classified by logic — four answers per component and a fixed row table —
instead of 43 named types (`docs/logic-taxonomy.md`, design
`docs/superpowers/specs/2026-11-14-logic-classification-design.md`).

**Why a human:** the questions, values and rows decide which competitor offers the operator sees
as the same; they replace a locked decision (15) and two ratified G7 thresholds.

**Needed:** tick every item in `docs/logic-taxonomy.md` and the two new S03 rows in
`docs/05-execution-plan.md`, or write the change wanted. A gambling-promotions expert should
review the same document when one is available.

**Status 2026-11-14:** ratified by the owner, every item as drafted, and the two new S03 threshold
rows. Expert review still open.
