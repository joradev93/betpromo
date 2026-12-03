# BetPromoAI — Locked decisions

**40 decisions, final.** These override every earlier document. Full context and screen
mockups are in `01-v1-specification.html`.

**Changed under G10 (2026-11-14):** decision 15 is superseded. Promotions are classified by their
logic — four questions per component and a fixed row table — instead of 43 named types
(`docs/logic-taxonomy.md`, ratified by the owner). Decisions 16, 17, 26 and the component model
below are reworded to match; nothing else changed.

**Changed 2026-11-27 (owner decision):** the MVP ships for **casino and live casino only**. See
"MVP product scope" below the table. Decision 2 is unchanged; the MVP enables two of its products.

**Changed 2026-11-27 (owner decision):** compliance checks **only the operator's own
promotions**, never a competitor's. See "Compliance scope" below the table. Decisions 28–30 are
unchanged; they now apply to the operator's promotions only.

**Everything listed here is V1.** There is no phased rollout, except the MVP product scope below.

---

## The 40

| # | Area | Decision |
|---|---|---|
| 1 | Auth | Email, password, confirm password only. No SSO, no social login. |
| 2 | Profile | **Sports focus removed.** Replaced with product type — multi-checkbox: sports betting / casino / live casino / poker / bingo. |
| 3 | Setup | The operator **may not have a website yet**. Promotions page URL is optional. |
| 4 | Setup | **No scraping during onboarding.** Own promotions run as a background job after project creation. |
| 5 | Setup | Accept **uploaded documents** — PDF, DOCX, TXT, CSV, XLSX. |
| 6 | Competitors | Keep the **"ready to scan"** state when a domain was already learned by another customer. |
| 7 | Extension | Onboarding step. Chrome only, download + install guide. Not on the Web Store. |
| 8 | Review | Full editable summary of everything entered. |
| 9 | Review | CTA **"Create project and start generating"** — this click writes to the database. Nothing persists server-side before it. |
| 10 | Review | **Onboarding draft held in local storage.** |
| 11 | Capture | **Manual HTML paste removed entirely.** |
| 12 | Capture | **Extension required, not optional.** If a site needs it and it isn't installed, the run pauses and blocks. |
| 13 | Capture | **Transparent chain of thought** — every real operation in plain language, including skipped steps with reasons. |
| 14 | Dashboard | **Hard limit of 3 competitors.** |
| 15 | Taxonomy | ~~**43 types** — 15 cross-vertical, 11 sports, 10 casino, 2 live casino, 3 poker, 2 bingo.~~ **Superseded by gate G10 (2026-11-14):** each component answers four logic questions (`attaches_to`, `earned_when`, `effect`, `reward_form`) with evidence from its own text; code computes one of **20 comparison rows** from the answers, or `unclassified` / `no_matching_row`. Names are never evidence. See `docs/logic-taxonomy.md`. |
| 16 | Taxonomy | **`vertical` is a separate field** from the logic answers (originally: from `type`; changed under G10). |
| 17 | Taxonomy | **Casino common fields:** `wagering_applies_to`, `game_contribution`, `is_wager_free`, `max_win`, `eligible_games`, `payout_form`, `new_customers_only`, `country_restrictions`. Under G10, `payout_form` is replaced by the `reward_form` logic answer. |
| 18 | Capture/Compare | **Product type scopes everything.** Promotions outside the operator's verticals are **not read at all**. |
| 19 | Compare | A competitor absent from the operator's vertical shows an **empty labelled column** ("no casino"), excluded from the gap count. Never an empty circle. |
| 20 | Dashboard | **No separate dashboard for the no-website operator.** Same screens, empty states. |
| 21 | Competitors | 3 is an **MVP constraint, not a plan tier**. Build the limit as a **configurable value**. |
| 22 | Competitors | **Swapping a competitor is a hard delete.** No archive. |
| 23 | Review | **Draft expires after 3 days.** File *references* only — never credentials or file contents. |
| 24 | Profile | **Changing product mix raises a persistent banner** prompting a re-scan, one-click action, stays until run. |
| 25 | Competitors | **Removing a competitor requires a confirmation dialogue** naming exactly what is destroyed — promotions, changes, history start date. |
| 26 | Parsing | **A promotion is one offer with many components**, each with its own logic answers, `vertical` and terms (originally `type`; changed under G10). |
| 27 | Capture/Compare | **A competitor's verticals are inferred from the first full scan**, re-checked periodically. |
| 28 | Compliance | **Rules are cited data, not model recall.** **If it can't be cited, it can't be flagged.** |
| 29 | Compliance | **Templates over rulebooks.** 9 templates + per-jurisdiction values cover all 22 rules. |
| 30 | Compliance | **Silence is never approval.** Uncovered jurisdictions and unobservable rules show as *not assessed*. |
| 31 | Generate | **Dashboard-first, chat scoped to one promotion.** One "Generate promotions" button; chat lives on each generated promotion's page. |
| 32 | Generate | **Conversational edits write to the structured promotion**, never to prose — which is what lets compliance re-run on every edit. Apply from the calculator takes the same path (S10i, owner 2026-12-03). |
| 33 | Export | **Four options.** Copy and Download live; **Jira and Webhook visible but disabled** with a `soon` badge. |
| 34 | Monitoring | **The extension teaches a site once.** After the first learn, stored rules replay **server-side, no extension, no user present**. |
| 35 | — | **Promo calendar assistant cut.** |
| 36 | — | **Template library cut.** |
| 37 | Dashboard | **Em-dash, never zero**, anywhere a value depends on history. Zero is a claim; a dash is the truth. |
| 38 | Identity | **Assigned once and carried forward, never recomputed.** Four-tier matching ladder. Components matched within. |
| 39 | Alerts | **No return window** — a vanished promotion is removed immediately. **But a single absence is not evidence of removal**: failed/incomplete scans produce no removals, and disappearance is confirmed across two consecutive complete scans. |
| 40 | Alerts | **Ambiguous matches surfaced, not hidden.** Default "same, changed", provisional, confirm-or-reject inline. Both confirmation *and rejection* stored as anchors. The alert never waits on an answer. |

---

## MVP product scope (owner decision, 2026-11-27)

The MVP is for **casino operators**. Only two products are enabled: **casino** and **live
casino**. Sports betting (with virtuals), poker and bingo come later.

| What | MVP rule |
|---|---|
| Verticals read, parsed and compared | `casino`, `live_casino`, and `multi` (always kept, decision 18) |
| Verticals not read | `sports`, `virtuals`, `poker`, `bingo`: dropped by the gate like any vertical outside the operator's products (decision 18) |
| Data model | Unchanged. All verticals and products stay in the domain model, so sports can return without a migration |
| Product choice in the UI | Casino and live casino can be chosen. Sports betting, poker and bingo render disabled with a `soon` badge (design brief §7a) |
| S03 accuracy | Measured on the components in the MVP verticals. The thresholds do not change; this is a product-scope decision, not a way to pass a test (`AGENTS.md` rule 2) |
| Sports fixtures and ground truth | Kept, not deleted. They are outside the MVP measurement until sports returns |

---

## Light theme (owner decision, 2026-11-30)

- **The dark theme is replaced by one light theme** in the Purity UI Dashboard look: light grey
  page, white cards with one soft shadow, radii 8 / 12 / 15 / 20px, teal accent with teal icon
  tiles, bold headings and uppercase buttons. There is no dark mode and no theme switch.
- Text stays readable: every text colour passes WCAG AA, so the greys, teal text and status
  colours are darker than the template's.
- Honesty conventions (design brief §7a) and every non-negotiable rule are unchanged.
- Design: `docs/superpowers/specs/2026-11-30-light-theme-design.md`.

---

## At least one competitor at onboarding (owner decision, 2026-11-30)

- **Onboarding step 3 requires at least one competitor.** "Skip for now" is removed, Continue
  stays disabled until one competitor is added, and the create action refuses a project without
  one. Without a competitor there is nothing to compare, no gap and no overnight alert, and no
  screen yet lets the operator add a competitor after onboarding (that is S10c settings).
- This replaces the "Skip for now" shown on the spec's Onboarding 3 mock. It can come back once
  competitors can be added later.

---

## Manual scan (owner decision, 2026-11-30)

- **Scans can be started by hand.** After onboarding, `/scan` shows an empty view with a
  "Run scan" button; nothing runs before the click. After a run the button reads "Run new scan"
  and is always there, because the operator may never set up a schedule.
- **One run does everything the operator has set up:** it learns every site not learned yet with
  the extension (the operator's own website and the competitors), reads the own website, the
  uploaded documents and every competitor, checks the operator's own promotions for compliance,
  and points to the comparison. Every step is shown live in plain words; nothing looks done before
  it is (design brief §7a).
- **Real sites, with hard spending limits.** A manual run reads the real sites from the owner's
  machine (`direct` egress) and calls the model. Limits, set in `.env`: $5 per run, $10 per
  calendar month, 150 model calls per run. They are strict: a run never spends past one. A
  confirmation before every run shows the sites, the month's spend and the limits. A run stops
  and says why at a limit or when the API account has no credit left.
- **Scans use Sonnet** (`SCAN_PARSER_MODEL`); the S03b accuracy gate stays on Opus
  (`PARSER_MODEL`). Sonnet's accuracy is not measured.
- **A separate worker process runs the scan** (`pnpm worker:serve`); the page follows it from the
  database. One run at a time, and one scan per competitor at a time, also against a night run.
- This replaces S10d decisions O3 ("no real scan after create") and O4 ("own promotions wait")
  for runs the operator starts by hand. Creating a project still starts nothing. The schedule
  (S08a) and the nightly measurement on real sites (S08b) stay `pending`; gate G6 is not resolved
  by this.
- Design: `docs/superpowers/specs/2026-11-30-manual-scan-design.md` (phase S10f).

### Follow-ups after the first real run (owner decisions, 2026-12-01)

- **The run log turns a loader on the step being read.** A running step shows a turning loader
  (lucide `LoaderCircle`). This is the one exception to "a spinner only inside a submitting
  button" (design brief §7): it marks work running now, not a page that is loading, so "skeletons,
  never spinners, on page load" still holds. The guard `tests/guards/ui-spinner.unit.test.ts`
  allows it in the scan run log only.
- **C5 (owner decision, 2026-12-01): a loader marks a running step: scan run log and chat
  chain-of-thought; skeletons on page or whole-component load.** The chat (phase S10g) turns the
  same loader on the step it is running now, so the exception above widens from the scan run log
  to any step that is running. A page or a whole component that is loading still shows a skeleton,
  never a spinner. The guard `tests/guards/ui-spinner.unit.test.ts` allows a loader in the scan
  run log files and in `apps/web/src/components/ai-elements/` (`loader.tsx`,
  `chain-of-thought.tsx`). Design: `docs/superpowers/specs/2026-12-01-ai-chat-design.md`.
- **The run log is newest first.** Inside a source the line being read is on top; finished
  promotion lines fold into one line with "Show all". The header shows the site and page being
  read, a progress bar and the time running.
- **An early end says so.** A run that stopped before it finished shows a notice under the
  header: why, what was not finished, and what to do, in plain words.
- **No developer instructions on screens.** Scan screens never name a command, a configuration
  file, an environment variable, the worker or the model vendor.
- **Two readings that disagree on every part of a promotion** drop it and fail the page as "the AI
  was not sure" (read again next scan) instead of failing as unreadable.
- **Every model call and every page failure of a manual run is logged** for diagnosis
  (`manual_scan_calls`, `manual_scan_failures`, migration 0008; worker only).
- Plan: `docs/superpowers/plans/2026-12-01-scan-improvements.md`.

---

## Accounts and email verification (owner decision, 2026-11-30)

- **One operator per installation in the MVP.** Sign-up and log-in guard the single workspace;
  the tables carry no account id. Several operators on one installation (multi-tenant) is later
  work, not MVP.
- **No email verification.** Sign-up does not send a verification email, the app does not ask
  for one, and there is no "verify your email" reminder. This closes the open question on email
  verification.

---

## Own rules without a policy document (owner decision, 2026-12-01)

- **An own rule may have no policy document and no link.** A company may have a rule that is
  simply how it works, written nowhere. For a rule with `jurisdiction: internal`, the document
  name and the link are optional.
- **The rule itself is then the citation.** A flag from such a rule shows "Your rule OWN-007,
  saved by <account> on <date>" (from `verified_by` and `verified_on`, which every save of the
  rule sets) and no link. The rule id
  and its text are still shown, so every flag stays traceable to a rule the operator wrote
  (CLAUDE.md rule 1 still holds: nothing is flagged without a rule id and a citation).
- **Regulatory rules are unchanged.** A rule of any other jurisdiction still needs its document
  and a working link; the rule schema refuses one without them.
- This is an exception to "every flag shows a working link" in `docs/compliance-rules.md`, for
  own rules only. That document is not edited; this entry is the record.
- Design: `docs/superpowers/specs/2026-12-01-backlog-12-design.md`, item 5.

---

## Promotion identity: other products section kept (owner decision, 2026-12-01)

- The section "A list card whose own page held only other products" of
  `docs/promotion-identity.md` (S10f, commit e225198) is accepted as written and stays.

---

## Compliance scope (owner decision, 2026-11-27)

Compliance checks **the operator's own promotions only**. A competitor's compliance is the
competitor's business, not the operator's.

| Promotion | Compliance checked |
|---|---|
| The operator's own promotions page ("your promotions" in onboarding) | Yes |
| Documents the operator uploads (decision 5) | Yes |
| Counter-promotions generated for the operator (decisions 31 and 32), on every edit | Yes |
| The drafted response in the overnight alert | Yes, once S06 exists; until then it says "Not checked for compliance" |
| Competitor promotions | **No.** Read, parsed, compared and monitored, but never checked and never shown with compliance flags or "not assessed" rows |

The engine itself does not change: it takes one `ParsedPromotion` and the operator's
jurisdictions, and does not know whose promotion it is. The caller decides what is passed to it.

The market is **global**, not Armenian (gate G9, answered 2026-11-27). The Armenian sites are test
fixtures. The UKGC and MGA rulesets stay; the internal ruleset stays the path that goes live
first (gate G5).

---

## The component model (decision 26)

**Promotion level** — qualifies the offer as a whole: `name`, `raw_text`, `terms_url`,
`min_deposit`, `currency`, `new_customers_only`, `country_restrictions`. Plus `verticals[]`,
**derived** from components.

**Component level** — anything that can differ between parts: the four logic answers
(`attaches_to`, `earned_when`, `effect`, `reward_form`, each with its evidence), `vertical`,
`wagering_requirement`, `wagering_applies_to`, `is_wager_free`, `expiry_days`, `max_win`,
`game_contribution`, `eligible_games`, `eligible_sports`, plus any field of the shared value-field
catalogue. The comparison row is computed from the answers, never stored by the model.
(Changed under G10, 2026-11-14: `type` and `payout_form` are replaced by the logic answers; the
per-type field lists are replaced by one shared catalogue.)

**Worked example** — "Welcome Package: 100% up to £100 + 50 spins + £10 free bet",
min deposit £20, new customers, GBP:

| Component | Logic answers | Row | Vertical | Terms |
|---|---|---|---|---|
| 1 | deposit · deposit_match · bonus | `deposit_offer` | multi | 100% match, max £100, **35x on bonus** |
| 2 | deposit · reward · free_spins | `deposit_offer` | casino | 50 spins @ £0.20, **wager-free**, max win £100 |
| 3 | deposit · reward · free_bet | `deposit_offer` | sports | £10 free bet, min odds 1.5, 7-day expiry |

The answers shown are `attaches_to` · `effect` · `reward_form`; `earned_when` is not stated by
this wording. All three parts share the "Deposit offer" row; the reward form and the terms are the
columns that tell them apart.

Why this shape: terms genuinely differ per component; coverage becomes precise (free spins
inside a package still count as offering free spins); alerts get sharper; verticals compose.

**It made a live UK rule checkable for free** — UKGC SRCP 5.1.1(3b) bans incentives spanning
more than one product category, which is a one-line count over `promotion.components`.

### Open — component boundaries

- "100% up to £100 plus 50 spins" → **two** components
- "50 spins a day for five days" → **one** component with a rate, not five
- "Deposit £20 for 20 spins or £50 for 60" → **one** component with tiers, not two

Write these into the extraction instructions and the test corpus, or the same offer splits
differently on different runs and every re-read looks like a change.

---

## The generation model (decisions 31–32)

**One place to generate.** A single button, no prompt required — it already has the gaps, the
licences, the product mix, and competitor field values to pitch against. A settings row
(how many, which verticals, aggressive or conservative) covers the rest without becoming a
form. The result is a table.

**One chat per promotion.** Each generated promotion has its own page with chat beside it,
scoped to that offer: request changes, ask why a value was chosen, explore alternatives,
draft copy and terms.

Neither original document was wrong about its own half — tables *are* the product, and
refining a promotion *is* a conversation. Scoping resolves it without picking a loser.

**Live compliance is the point of putting chat here.** Because rules are cited data, every
edit re-runs the checks instantly and mechanically. Only works because compliance is separate
from generation, and because decision 32 keeps edits structured.

**Eligible games from the chat (owner decision, 2026-12-02, after the third user test).** One
narrow exception to decision 32: a chat change may set a component's `eligible_games`, the only
text value it can write. It is a list of 1 to 20 names, each at most 60 characters, and each name
must be words the operator wrote in that chat (`packages/generation/src/agent/own-words.ts`), so
the model can neither invent a game nor copy text from a competitor page. The assistant shows the
exact list and sets it only after the operator says yes; the value is shown as "You set this in
the chat". The name, terms text and every other text field stay out of reach.

---

## Monitoring architecture (decision 34)

The extension is a **one-time teacher**. It learns the structure, stores the rules against
the domain, and scheduled scraping replays them server-side — no extension, no user present.

**One case still needs a state.** Learned rules solve *structural* difficulty — which tabs to
open, which modals to expand, when rendering finished. They do not automatically solve sites
whose difficulty is *getting in at all*. Keep a status for "learned, but server-side replay
refused" so those run when the user is next active rather than silently going stale — and so
the frequency can be measured rather than assumed.

---

## Money layer (S10i, owner decisions 2026-12-03)

The product prices each promotion, not only whether it exists. Spec:
`docs/superpowers/specs/2026-12-03-money-layer-design.md`.

- **Level 1 only.** Figures come from the promotion's stated terms and a published simple model
  (bonus value = amount × (1 − wagering × house edge / contribution); free spins = spins × spin
  value × RTP; break-even wagering = contribution / house edge). No simulation, no KPIs that need
  the operator's own data (ROI, LTV, bonus cost / GGR).
- **Never inferred.** A term the promotion does not state is never filled in: the component is
  "not calculable" and the missing terms are named. Money stated only as free text is not read.
- **No wagering stated** → the face value as an upper bound, "up to X (wagering not stated)" (O0).
- **RTP ranges**: slots 94–97%, live casino / table games 94–99.5% (O1), chosen by the component's
  product, never by game names. In the calculator the range is preset and the operator can change
  it; the same number at both ends is one exact RTP (owner, 2026-12-03).
- **No expert gate** for this phase (O2); every figure is labelled "estimate" with the model's
  limits.
- **Levels are alternatives** and are not added up, except tournament place prizes and deposit
  levels / tiers. Components in one `choice_group` are never added.
- "Your cost" is never shown negative or as 0 at high wagering. Where the wagering reaches
  break-even the simple model gives 0 or less, but players who win early still cost something (user
  test 6, 2026-12-03): the screen says "not modelled" and gives no total, never "no cost".
- A max win that cuts the value is said: "up to X (capped by max win)".
- **Deposit levels add up** "if the player makes every deposit", each level priced at the
  operator's average deposit when one is entered, else at its full bonus, else at its minimum
  deposit; the total says which. A level whose minimum deposit is above the average deposit pays
  nothing at that deposit, and says so (owner, 2026-12-03).
- **Comparison is neutral** (owner, 2026-12-03): each money value shows an arrow and plain words
  against the first column ("↑ 300 AMD more than Your draft"), in the one accent colour, never red
  or green. More is dearer for the operator and better for the player at once.
- **Apply from the calculator** (owner, 2026-12-03, amending decision 32): the calculator may change
  the draft, but only the chat's way. Apply shows the changes ("field: was → becomes") and asks to
  confirm; the change is stored in the line chat as a message and its reply, committed as a typed
  `Patch` through `commitChatPatch` (terms written again, compliance and generation limits checked
  again), and no model is called. A draft that changed since the calculator opened is refused.
- **Export CSV**: the assumptions, the values tried, the table with its arrows in words, and the
  model's limits.

## Cut from the product

| Feature | Note |
|---|---|
| Promo calendar assistant | Needed a fixtures data source competitor scanning never provides. |
| Template library | Removed entirely. |
| Promotion return window | No resurrection of vanished promotions. |

Calendar and featured-game promotions remain **readable** — competitors run them. Only the
product features are cut. (Originally worded as the types `calendar_promo` and `featured_game`;
under G10 they are classified by their logic like every other promotion.)

---

## Noted for later

- **Subscription plans.** The competitor limit becomes dynamic. Build it as configuration now.
- **Integrations.** Jira and webhook disabled. Consider recording clicks as demand signal.

---

## Open questions

1. **Compliance rules need a human reviewer.** Cited, but assembled by reading regulator
   material rather than by a professional. Open within them: where poker sits in UKGC's four
   product categories; whether live casino is separate; whether the 10x cap applies per
   component or per offer; MGA severity levels; verbatim LCCP text.
2. **Component boundary rules.** Model decided, split rules not.
3. **Document parsing.** PDF and CSV need different extraction from HTML.

Email verification is decided: there is none (owner decision, 2026-11-30, below).

---

## Standing risk — decision 11

Removing manual paste moved the hardest, least predictable problem to first. Decision 34
softens it — the extension is needed once per site, not forever — but:

- **V1 cannot ship until the extension works.**
- **Corporate Chrome policy** commonly disables unpacked extensions outright.
- **Web Store review time is outside your control.**
- Re-learning after a site redesign still needs the extension. At a limit of 3 competitors, a
  user who cannot install one eventually loses a third of their product.

*Middle option: keep paste as an internal-only tool for building the test corpus and for
support when a site defeats everything else.*

## Standing risk — classification (decision 15, superseded by G10)

The original risk was misclassification between near-neighbour type names (welcome bonus with
spins vs `deposit_match_spins`; leaderboard vs tournament; free bet vs risk-free bet). Under G10
names play no part, so that risk is gone. What remains:

- **A wrong answer to one question** moves a component to the wrong row. Defence: every answer
  carries evidence that must be in the promotion's own text, and the rows are computed by fixed
  code, so an expert reviews four answers and a rule table rather than a label.
- **List pages carry little or no logic.** A list page only finds promotions (name, presence,
  link); logic, amounts and terms come only from each promotion's own page (rule 2.4, owner
  decision 2026-11-15). Defence: every listed promotion's own page is read (S07/S08). On the S03
  corpus, 124 promotions are listed and 22 have their own page captured so far.
- **New mechanics** that fit no row land in `no_matching_row` — this replaces the planned
  `other` type. A stream of them tells you which row to add next (a ratified change to
  `docs/logic-taxonomy.md`).

A **test corpus** is still the only way to measure accuracy rather than hope for it. **The same
corpus proves three things** — extraction accuracy, classification accuracy, and identity
stability.
