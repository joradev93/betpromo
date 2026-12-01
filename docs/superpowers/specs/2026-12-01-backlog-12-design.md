# Backlog of 12 — own rules, generation limits, compare drawers (design, 2026-12-01)

Owner: Jora. Agreed item by item in discussion on 2026-12-01; this document writes the twelve
items down so they can be built in parallel. It builds on
`docs/superpowers/specs/2026-12-01-own-rules-and-generation-design.md` (own rules, S09, S10c),
which stays valid except where this document changes it.

Owner decisions recorded with it in `docs/decisions.md`, "Own rules without a policy document"
and "Promotion identity: other products section kept" (both 2026-12-01).

---

## 1. Intent

The operator's own rules are the one rule set for every promotion — the ones they run today and
the ones the app drafts for them. Today the check already uses one set for both, but the
generator does not know the rules exist: it drafts a promotion and the check flags it
afterwards. The operator wants drafts that already respect their rules and their business
limits, and a comparison screen where every mark can be opened and every gap can be answered
with a draft in one click.

Success, in the operator's words:

- "If I set the highest wagering to 35x, the app never drafts 40x."
- "I can tell the app our business limits (lowest wagering, biggest bonus) without pretending
  they are compliance rules."
- "A rule that is just how we work does not need a policy document."
- "On /compare I see a gap, I press Generate, I see the draft next to the gap."
- "Every tick on /compare opens the promotion behind it, and from there the real page."

### Non-goals

- Filling the "How many" count with improved versions of own promotions when gaps are fewer
  (owner, 2026-12-01: not now).
- Paid model calls. Generation and chat stay deterministic (S09 design); nothing in this work
  calls the Anthropic API.
- Opening terms links (owner decision D11 stands: the engine never fetches).
- Editing a locked spec document. The one rule change (item 5) is an owner decision recorded in
  `docs/decisions.md`; `docs/compliance-rules.md` is not edited.

### Anti-goals (would be a failure even if it works)

- A draft value that looks compliant because the generator copied the rule's number without
  saying so. Every value a rule or a limit changed carries a reason that names it.
- A limit or a rule that silently fails to apply. When the generator cannot satisfy a rule
  (no source value, a basis it cannot convert), it says so in the reason, and the compliance
  check still runs and flags it.
- A not-checked result rendered as passed (CLAUDE.md rule 7). The terms-link rule on a draft is
  "not assessed", never a tick.
- An invented link. "Open on <site>" links only to a URL the scan actually read.

---

## 2. The twelve items

### Part A — the rule form (items 3, 4, 5, 6, 7)

**Item 3. "Highest wagering allowed" accepts numbers only.** The input keeps only digits and one
decimal point as the operator types (paste included); the "x" is shown as a fixed suffix outside
the input, not typed. `parseMax` keeps accepting "35x" so stored forms and old drafts still load.
Zero and empty stay refused on save with the current message.

**Item 4. "The rule in your words": a placeholder per kind and a prefilled default.**

- Each kind has its own placeholder (`KIND_PLACEHOLDER` in `own-rules/kinds.ts`).
- A new rule's text is prefilled from the kind and the values, and follows the values while the
  operator edits them, until the operator types in the text box; from then on it is theirs.
  Editing an existing rule never rewrites its stored text.
- Default sentences (builder may polish the words, not the meaning):

  | Kind | Default text |
  |---|---|
  | Maximum wagering | "Wagering must not exceed 35x [the bonus / deposit and bonus / winnings] [on each part of the offer / on the whole offer]." Parts in brackets only when set. |
  | Terms must state | "The terms must state: minimum deposit, wagering, expiry." |
  | Words we never use | "We never use: risk-free, guaranteed." |
  | If one thing is stated, another must be too | "If the terms state free spins, they must also state: wagering, expiry." |
  | Terms link must be present | "Every promotion must have a terms link." |

- Checks use the values only, never this text (unchanged).

**Item 5. Policy document and link are optional for own rules.** See the owner decision in
`docs/decisions.md`. In code:

- `packages/compliance/src/rule.ts`: `document` and `url` become optional **only** for
  `jurisdiction: internal`; a regulatory rule without either still fails the schema (a
  `superRefine` check, with a unit test for both cases).
- The form shows both fields as optional ("Policy document (optional)", "Link (optional)").
  A link without a document name is allowed; a link that is not http(s) is still refused.
- Citation wherever a flag shows its rule (compliance flag card, the generated promotion's
  compliance panel, the export):
  - with a document: as today, document name and link;
  - without one: "Your rule OWN-007, saved by <account> on <date>", from `verified_by` and
    `verified_on`, with no link. Never an empty link, never "undefined".
- The own-rules table on /settings shows "No policy document" in the citation column for such a
  rule.

**Item 6. A clear description per kind.** When a kind is selected, a short block under the picker
replaces the one-line hint: what the rule checks, one example of a promotion it would flag, and
when it shows "not checked". Plain words, no field keys, no template names (`KIND_HELP` in
`kinds.ts`). Example for Maximum wagering: "Checks every part of a promotion that has a wagering
requirement. Example: your limit is 35x and a welcome bonus asks for 40x — it is flagged. If a
promotion does not say its wagering, it shows as not checked, not as passed."

**Item 7. Rename "Terms link must work" to "Terms link must be present".** Label, hint, tests and
the e2e text. The stored template (`TERMS_REACHABLE`) does not change, so stored rules keep
working.

### Part B — generation obeys rules and limits (items 1, 2, 12, plus one-line generation)

**Item 1. The generator obeys the rule set.**

Approaches considered:

| Approach | What it means | Trade-off |
|---|---|---|
| **Generate, check, repair (chosen)** | Generate as today, run the same compliance engine the check uses (mechanical templates only, offline), repair each breach with a fixed repair per template, check again. | Generator and check can never disagree about basis, scope or product, because the engine decides both. Needs one repair function per template. |
| Constrain while generating | Read each rule's values and clamp inside the stance code. | Re-implements the engine's matching (basis, scope, products) inside the generator; two copies drift. |
| Check only, as today | Leave the generator alone; the check flags drafts afterwards. | The operator gets drafts that break their own rules — what they asked us to stop. |

The rule set is the one `currentRuleset(client)` returns for the operator: own rules plus the
regulatory rules of their licences (builder: the same call the generated compliance check uses).
*Claude's call:* regulatory caps are obeyed too, not only own rules, because "one rule set for
all promotions" applies to them equally; the operator can see it in the reason text.

Repairs, per template (mechanical only; judgement and platform rules are never repaired):

| Template | Repair | Reason text when it applied | When it cannot repair |
|---|---|---|---|
| MAX_WAGERING | Lower the wagering multiplier to the rule's maximum, on the part or offer the engine flagged. | "Limited to 35x by your rule OWN-003 (competitors: 40x)." | The draft's basis differs from the rule's basis and is not convertible: leave the value, reason says why; the check flags it. |
| PROHIBITED_PHRASE | Remove the phrase from the generated name and text (the generator wrote that text, so nothing a source stated is lost). | "Removed 'risk-free' because of your rule OWN-005." | — |
| REQUIRED_FIELD | Fill the missing field from competitor values of the same line, by the stance rule (median / beat best). | "Added because your rule OWN-002 asks for it; value from competitors." | No competitor states it: leave it missing, reason says "your rule OWN-002 asks for this; no competitor states it, fill it in" — the check flags it. |
| CONDITIONAL_FIELD | As REQUIRED_FIELD, for the "then" fields of a part that states the "if" field. | as above | as above |
| TERMS_REACHABLE | none (item 12) | — | — |

Repair runs at most twice (repair, check, repair, check); whatever still breaches is left for the
check to flag. Reasons are a new `Reason` kind (`rule_limited` or similar) carrying the rule id,
the value before and after, and the text. `applyPatch` stays the only writer of a stored
promotion; a chat edit that breaks a rule is not repaired silently — the chat reply says the rule
it breaks, and the check flags it (the operator's explicit choice wins over a repair).

**Item 2. "Generation limits" on /settings.** A new section, below own rules, titled "Generation
limits", with one line explaining they are business limits for drafts only and are never
compliance rules (they never flag anything).

- Limits (*Claude's call* on the list; all optional, blank means no limit):
  lowest wagering (x), highest wagering (x), highest bonus amount (in the operator's currency),
  highest match percent, highest free spins count.
- Stored in a new table, one row (migration `0013_generation_limits.sql`).
- Applied after the stance value and before rule repair. Order of strength: rules beat limits
  (a compliance rule is stronger than a business wish). If a limit and a rule conflict (lowest
  wagering 40x, rule maximum 35x), the rule wins and the reason says so; the settings form shows
  a warning when it sees a conflict with an active own rule.
- Reason text: "Raised to 20x by your generation limit (lowest wagering)". An amount limit in a
  currency the draft does not use is not applied, and the reason says so.
- Numbers only, same input behaviour as item 3.

**Item 12. The terms-link rule on a draft is not assessed.** A draft has no page yet. The check of
generated promotions passes a "draft" context to the engine; `TERMS_REACHABLE` then returns
"not assessed" with the reason "appears after publishing", never a breach and never a pass. The
check of own promotions is unchanged.

**Generate for one line** (needed by part D). The generator accepts an optional single target
line (vertical, row, form) and returns one promotion for it, with the same origin, reasons,
limits and repairs. The data layer exposes a function that creates a one-promotion batch for a
line with the operator's saved stance.

### Part C — compare drawers (items 10, 11)

**Item 10. /compare marks open the promotions behind them.** A check mark is a button. Clicking it
opens the same side drawer as /competitors/[domain] with the promotion's detail. When several
promotions cover one cell, the drawer first lists them by name, and a name opens its detail.
"You" cells open the operator's own promotions the same way.

- `packages/compare`: each line gains, per party, the ids of the promotions that put it there
  (additive field; nothing existing changes).
- The drawer moves out of `competitors/[domain]/promotion-table.tsx` into a shared component
  (`components/promotion/promotion-drawer.tsx`) used by both screens.
- Crosses, "not scanned" and "not confirmed" stay plain text: there is nothing to open.

**Item 11. "Open on <site>" in every promotion drawer.** Opens the source page in a new tab
(`target="_blank" rel="noopener noreferrer"`), label "Open on totogaming.am". The URL is, in this
order: the promotion's own page (its `page_url` anchor), else the list page the scan read it from
(`competitor_pages.url`). If neither is known, no link — never a guessed URL. The existing
"Terms" link stays.

### Part D — generate from /compare (items 8, 9), after B and C

**Item 8. A Generate button on each gap row.** It generates one draft for that line (part B's
one-line generation, the saved stance) and opens it in the drawer: the draft's values with their
reasons, its compliance result, and a link "Open in generator" to `/generate/[id]` for chat and
export. Only gap rows get the button.

**Item 9. A "Your draft" column.** The newest draft for each line, from any source (this button or
a /generate batch), is shown in a new column "Your draft" next to "You", and opens in the drawer.
Lines without a draft show an em-dash. A draft is linked to its line by its stored origin
(vertical, row, form), which every generated promotion already has, so no new table is needed;
*Claude's call:* migration 0014 is added only if the builder finds the origin insufficient (for
example, it needs an index). A line that already has a draft does not offer Generate, so nothing
is drafted twice (owner request, 2026-12-01; this replaces "Generate again makes a newer draft"). A
draft is changed in the generator's chat.

---

## 3. Build waves and file ownership

No two agents edit the same file in one wave.

| Wave | Agent | Items | Owns |
|---|---|---|---|
| 1 | A | 3, 4, 5, 6, 7 | `apps/web/src/own-rules/*`, `settings/rule-form.tsx`, `settings/own-rules.tsx`, `settings/copy.ts`, `settings/actions.ts`, `packages/compliance/src/rule.ts`, citation rendering (`compliance/flag-card.tsx` and the shared citation helper it should create, used by the generate compliance panel and export), `e2e/s10c/settings.spec.ts` |
| 1 | B | 1, 2, 12, one-line | `packages/generation/**`, `packages/compliance/src/{engine,terms,result}.ts`, `db/migrations/0013_*`, `apps/web/src/data/{generation-store,generated-compliance,generation-limits}.ts`, a new `settings/generation-limits.tsx` with its own action file, one added section in `settings/page.tsx`, `generate/**` except citation rendering, `e2e/s10c/generate.spec.ts` |
| 1 | C | 10, 11 | `packages/compare/**`, `compare/**`, `competitors/[domain]/promotion-table.tsx`, new `components/promotion/**`, the data loaders /compare needs, a new `e2e/s10c/compare.spec.ts` |
| 2 | D | 8, 9 | `compare/**` (after C), a compare action for one-line generation, the drawer's draft view |

A's citation helper is used by B's compliance panel only after wave 1; until then B leaves the
panel's citation code as it is.

Every agent: TDD, no commits, no paid AI, no live verify steps; its phase's unit and integration
tests, typecheck, lint and format green before it reports. After each wave: an independent review
per part, fixes, then the full `pnpm verify`, then PROGRESS.md entries.

## 4. Left to the builder

- Exact words of placeholders, descriptions and reason texts, within the meanings above.
- The name of the new reason kind and of the engine's draft context.
- How the prohibited-phrase repair rewrites the generated sentence, as long as it adds no claim.
- Layout of the generation limits section and of the multi-promotion list in the drawer, within
  `docs/design-brief.md`.
