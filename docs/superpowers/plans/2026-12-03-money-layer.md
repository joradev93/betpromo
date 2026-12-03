# Money layer (S10i, steps 1–2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Price every casino promotion component whose stated terms allow it, and show the price on every promotion card and in "Compare all" on the line page.

**Architecture:** A new pure package `@betpromo/economics` (no I/O, no AI) turns a `ParsedPromotion` into estimates: figures as ranges over an RTP assumption, the assumptions used, or a "not calculable" reason. The web app formats them in one shared "Money (estimate)" section used by the promotion tab and the draft card, and as a `money` section of the comparison table.

**Tech Stack:** TypeScript, pnpm workspace, Vitest (`unit` project), Next.js App Router, React server components rendered with `renderToStaticMarkup` in unit tests, Playwright e2e.

**Spec:** `docs/superpowers/specs/2026-12-03-money-layer-design.md` (approved 2026-12-03). This plan covers spec §6 steps 1 and 2 only. Steps 3 ("what if") and 4 (stored RTP, chat tool) get their own plan after the owner checks step 2 on real data.

## Global Constraints

- Never infer a term: a field the promotion does not state is never filled in; the result is `not_calculable` with the missing terms (CLAUDE.md rule 2).
- Never show `0` or a blank for an unknown price: "not calculable" or an em-dash (rule 6, design brief §7a).
- No wagering stated (and not wager-free) → the face value as an upper bound, "up to X (wagering not stated)" (owner O0).
- RTP ranges: slots 94–97%; live casino / table games 94–99.5% (owner O1). Category from the component's `vertical`: `live_casino` → live, anything else → slots. Never from game names.
- Game contribution: only map keys exactly `slots` (slots category) or `table_games` / `live_casino` (live category); otherwise 100%, recorded as an assumption; contribution 0 → `not_calculable` (`no_contribution`).
- "Your cost" is never shown negative: a value ≤ 0 shows "no cost to you on average".
- Levels are not summed, except `ranked_competition` place prizes and deposit levels / `deposits_covered` tiers. Components in one `choice_group` are never added.
- Copy: "Money (estimate)", "Value per player (your cost)", "Break-even wagering", "Simple model: ignores busting, volatility and max-bet rules." Wording about the player's loss is not used.
- Tests never call the paid API. No commits (owner rule): leave every change in the working tree.

## Review Focus

1. A component with spins but no `spin_value` (common in real data) → `not_calculable` naming `spin_value`, never a number. Test in Task 3.
2. A draft or own promotion with several components, some not on the line → "Compare all" prices only the components on the line; the card prices all. Test in Task 6.
3. `deposit_offer` with `match_percent` but no `max_bonus` and no `min_deposit` → `not_calculable` (no deposit to price at), not "up to ∞". Test in Task 3.
4. A promotion with no `currency` → money figures shown without a currency code, never a guessed one. Test in Task 5.
5. A level that states a field the component also needs (e.g. `wagering_requirement` only in levels) → each level priced with the level's value merged over the component's. Test in Task 4.

---

### Task 1: Phase scaffolding and the empty package

**Files:**
- Create: `docs/phases/S10i-money-layer.md` (header like `docs/phases/S10h-line-page.md`: owner decisions O0–O2, approach A, spec and plan links; tasks list of this plan)
- Modify: `docs/05-execution-plan.md` (row `| \`S10i\` | Money layer | agent | S10h | \`pnpm verify:s10i\` | \`todo\` |` after S10h; one paragraph after the S10h paragraph pointing at the phase file)
- Modify: `docs/decisions.md` (section "Money layer (S10i)": level 1 only, O0, O1, O2, the levels rule)
- Create: `packages/economics/package.json` (`@betpromo/economics`, like `packages/compare/package.json`, dependency `@betpromo/domain`), `packages/economics/tsconfig.json`, `packages/economics/src/index.ts`
- Modify: `apps/web/package.json` (dependency `"@betpromo/economics": "workspace:^"`), `package.json` (`"verify:s10i": "tsx scripts/verify/cli.ts S10i"`)
- Modify: `scripts/verify/steps.ts` (S10i: typecheck, lint, format, browsers, unit `packages/economics apps/web scripts/verify`, db:up, db:migrate, e2e `e2e/s10i e2e/s10h` with `setup` and `chromium` projects, like S10h), `scripts/verify/verify.unit.test.ts` (S10i in the phase list)

- [ ] **Step 1:** add `'S10i'` after `'S10h'` in the expected list in `scripts/verify/verify.unit.test.ts`; run `pnpm exec vitest run --project unit scripts/verify` → FAIL.
- [ ] **Step 2:** make the doc, plan-row, package and steps changes above; run `pnpm install`.
- [ ] **Step 3:** `pnpm exec vitest run --project unit scripts/verify` → PASS; `pnpm typecheck` → PASS.
- [ ] **Step 4:** no commit (owner rule).

### Task 2: The maths

**Files:**
- Create: `packages/economics/src/types.ts`, `packages/economics/src/maths.ts`
- Test: `packages/economics/src/maths.unit.test.ts`

**Interfaces — Produces (`types.ts`):**
```ts
export type RtpCategory = 'slots' | 'live';
export interface Range { readonly low: number; readonly high: number } // low <= high
export interface EstimateContext { readonly rtp?: number } // exact RTP (0..1); step 4 adds per-game values
export type Assumption =
  | { readonly id: 'rtp_range'; readonly category: RtpCategory; readonly range: Range }
  | { readonly id: 'rtp_exact'; readonly rtp: number }
  | { readonly id: 'contribution_full' }
  | { readonly id: 'wagering_basis_assumed' }   // wagering stated, basis not: computed on `bonus`
  | { readonly id: 'wagering_not_stated' }      // O0: upper bound
  | { readonly id: 'every_deposit' }            // a total over deposit levels / tiers
  | { readonly id: 'stated_prizes' };           // a total over place prizes
```
**Produces (`maths.ts`):**
- `RTP_RANGES: Record<RtpCategory, Range>` = `{ slots: {low: 0.94, high: 0.97}, live: {low: 0.94, high: 0.995} }`
- `categoryOf(vertical: Vertical): RtpCategory`
- `rtpOf(category, context): { range: Range; assumption: Assumption }` (exact → low = high)
- `contributionOf(component, category): { c: number; assumed: boolean }` (fraction 0..1)
- `bonusValue(i: { amount: number; wagering: number; basis: 'bonus' | 'winnings' | 'deposit_and_bonus'; deposit?: number; rtp: number; c: number; cap?: number }): number` — §5.2: `amount × (1 − W·e/c)` floored at 0; `deposit_and_bonus`: `max(−deposit, amount − W·(deposit + amount)·e/c)`; then `min(value, cap)`.
- `breakEven(i: { rtp: number; c: number; basis; amount?: number; deposit?: number }): number` — `c/e`; `deposit_and_bonus`: `amount·c/((deposit + amount)·e)`.
- `over(range: Range, f: (rtp: number) => number): Range` — evaluates both ends, returns sorted.

- [ ] **Step 1: tests** in `maths.unit.test.ts` (exact RTP 0.96 unless said):
  - `bonusValue({amount:100,wagering:20,basis:'bonus',rtp:.96,c:1})` → `20`; wagering 10 → `60`; wagering 30 → `0` (floor).
  - `deposit_and_bonus`, deposit 100, amount 100: wagering 10 → `20`; wagering 40 → `-100` (floor at −deposit).
  - contribution 0.5, amount 100, wagering 10 → `20`.
  - cap 50, wagering 0 → `50`.
  - `breakEven({rtp:.96,c:1,basis:'bonus'})` → `25` (toBeCloseTo); `deposit_and_bonus` amount 100 deposit 100 → `12.5`.
  - `over({low:.94,high:.97}, rtp => breakEven({rtp,c:1,basis:'bonus'}))` → `{low≈16.67, high≈33.33}`.
  - `categoryOf('live_casino')` → `'live'`; `categoryOf('casino')` → `'slots'`.
  - `contributionOf({game_contribution:{slots:50}}, 'slots')` → `{c:.5, assumed:false}`; `{roulette:10}` → `{c:1, assumed:true}`; no map → `{c:1, assumed:true}`; `{table_games:0}` for `'live'` → `{c:0, assumed:false}`.
- [ ] **Step 2:** `pnpm exec vitest run --project unit packages/economics` → FAIL (module missing).
- [ ] **Step 3:** implement `types.ts`, `maths.ts`.
- [ ] **Step 4:** same command → PASS.

### Task 3: One component

**Files:**
- Create: `packages/economics/src/estimate.ts`
- Test: `packages/economics/src/estimate.unit.test.ts`

**Interfaces — Produces:**
```ts
export type FigureId =
  | 'headline' | 'value_per_player' | 'value_at_min_deposit' | 'value_at_max_bonus'
  | 'break_even_wagering' | 'value_per_100' | 'total_cost' | 'per_paid_place' | 'per_day'
  | 'reward_range';
export interface Figure {
  readonly id: FigureId;
  readonly unit: 'money' | 'multiplier';
  readonly range: Range;
  readonly bound?: 'up_to' | 'from';         // O0, one-sided reward_range
  readonly noCost?: true;                    // value <= 0 at the high end: "no cost to you on average"
}
export type NotCalculableReason =
  | 'missing_terms' | 'odds_unknown' | 'completion_unknown' | 'free_text' | 'no_contribution' | 'not_priced';
export type Estimate =
  | { readonly kind: 'estimate'; readonly figures: readonly Figure[]; readonly assumptions: readonly Assumption[] }
  | { readonly kind: 'not_calculable'; readonly reason: NotCalculableReason; readonly missing?: readonly string[] };
export function estimateComponent(fields: Component, context?: EstimateContext): Estimate;
```
(`fields` may be a component with a level merged over it; Task 4 does the merge.)

Dispatch on `rowOf(component.logic)` and the spec §5.3 table. Money amount `B` = `reward_amount ?? bonus_value`; spins value `X = spins_count × spin_value × rtp` (added to `B` when both). Wagering: `is_wager_free === true` or `wagering_applies_to === 'none'` → wager-free; `wagering_requirement` undefined → O0 (`bound:'up_to'`, face value at the high RTP end, assumption `wagering_not_stated`); basis undefined → `bonus` + `wagering_basis_assumed`. Cap = `max_win ?? keep_winnings_cap ?? max_payout`. Rows not in §5.3 → `not_priced`. Missing terms are listed by field name.

- [ ] **Step 1: tests** (context `{rtp: 0.96}` unless said; helper builds a component with `logic` for the row):
  - deposit_offer `{match_percent:100, max_bonus:200, min_deposit:20, wagering_requirement:20, wagering_applies_to:'bonus'}` → figures `headline` 200, `value_at_min_deposit` 4 (B=20), `value_at_max_bonus` 40, `break_even_wagering` 25.
  - deposit_offer `{match_percent:100}` only → `not_calculable`, `missing_terms`, missing contains `max_bonus` and `min_deposit`.
  - deposit_offer `{match_percent:100, max_bonus:200}` with no wagering → `value_at_max_bonus` `{bound:'up_to', range 200..200}`, assumptions include `wagering_not_stated`, `break_even_wagering` still present.
  - signup_reward `{spins_count:50, spin_value:0.2, is_wager_free:true}` → `value_per_player` 9.6.
  - signup_reward `{spins_count:50}` → `not_calculable`, missing `['spin_value']`.
  - signup_reward `{bonus_value:100, wagering_requirement:40, wagering_applies_to:'bonus'}` → `value_per_player` 0 with `noCost: true`.
  - cashback `{cashback_percent:10, basis:'net_loss'}` (cash, no wagering stated) → `value_per_100` 10 with `bound:'up_to'`... **ruling:** cashback paid as `cash` (`logic.reward_form.value === 'cash'`) is wager-free by nature → `value_per_100` 10 exact; paid as `bonus` with no wagering → `up_to`.
  - cashback `{cashback_percent:10}` → missing `['basis']`.
  - ranked_competition `{prize_pool:1000, places_paid:10}` → `total_cost` 1000, `per_paid_place` 100.
  - random_drops `{prize_pool:700, duration_days:7}` → `total_cost` 700, `per_day` 100.
  - instant_random_reward `{reward_range:{min:1,max:500}}` → `reward_range` 1..500; `{max:500}` → `bound:'up_to'`.
  - missions → `completion_unknown`; prize_draw / loyalty → `free_text`; refer_a_friend `{referrer_reward:'50 AMD'}` → `free_text`; refer_a_friend `{bonus_value:50, is_wager_free:true}` → `value_per_player` 50.
  - `{game_contribution:{slots:0}}` on a casino signup_reward with wagering → `no_contribution`.
  - range: context `{}` on signup_reward `{bonus_value:100, wagering_requirement:10, wagering_applies_to:'bonus'}` casino → `value_per_player` low 40 (rtp .94) high 70 (rtp .97); assumptions include `rtp_range` slots.
- [ ] **Step 2:** run `pnpm exec vitest run --project unit packages/economics` → FAIL.
- [ ] **Step 3:** implement `estimateComponent`.
- [ ] **Step 4:** same command → PASS.

### Task 4: The whole promotion

**Files:**
- Create: `packages/economics/src/promotion.ts`; export everything from `packages/economics/src/index.ts`
- Test: `packages/economics/src/promotion.unit.test.ts`

**Interfaces — Produces:**
```ts
export interface PartEstimate {
  readonly at: number;                                  // component index
  readonly estimate: Estimate;                          // the component without levels / tiers
  readonly levels: readonly { readonly level: number; readonly condition: string; readonly estimate: Estimate }[];
  readonly total?: { readonly figure: Figure; readonly assumption: Assumption }; // every_deposit / stated_prizes
}
export function estimatePromotion(promotion: ParsedPromotion, context?: EstimateContext): readonly PartEstimate[];
```
A component with `levels` → `estimate` is computed on the component alone only when it states the needed terms itself, else omitted in favour of levels: **ruling:** when levels exist, `estimate` = the component's own result (often `not_calculable`) and the UI shows levels; each level = `estimateComponent({...component, ...level, levels: undefined})`. `deposits_covered` tiers → one level-like entry per tier (`condition` "Deposit N"), each `{...component, match_percent, max_bonus}`. `total`: deposit_offer → sum of each level's / tier's `value_at_max_bonus` (assumption `every_deposit`); ranked_competition with levels carrying `bonus_value`/`reward_amount` and no `prize_pool` → `total_cost` = sum (assumption `stated_prizes`). A total is omitted if any summed entry is `not_calculable` or `up_to`.

- [ ] **Step 1: tests:**
  - deposit_offer with levels `[{condition:'1st', match_percent:100, max_bonus:100, wagering_requirement:10, wagering_applies_to:'bonus'}, {condition:'2nd', match_percent:50, max_bonus:200, wagering_requirement:10, wagering_applies_to:'bonus'}]`, rtp .96 → level values at max bonus 60 and 120; `total` 180 with `every_deposit`.
  - wagering only in levels (Review Focus 5): component `{wagering_requirement: undefined}` levels each with `wagering_requirement:10` → levels priced (not `up_to`).
  - `deposits_covered: [{deposit_number:1, match_percent:100, max_bonus:100}, {deposit_number:2, match_percent:50}]` + component `wagering_requirement:10` → tier 2 `not_calculable` (missing `max_bonus`), no `total`.
  - ranked_competition levels `[{condition:'1st place', bonus_value:500},{condition:'2nd place', bonus_value:300}]`, no `prize_pool` → `total` `total_cost` 800 with `stated_prizes`.
  - two components with the same `choice_group` → two parts, no combined figure anywhere.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS; `pnpm typecheck` → PASS.

### Task 5: "Money (estimate)" on every promotion card

**Files:**
- Create: `apps/web/src/components/promotion/money-text.ts` (formatting + copy), `apps/web/src/components/promotion/money-section.tsx`
- Modify: `apps/web/src/components/promotion/promotion-detail.tsx` (render `<MoneySection promotion={promotion} />` after the components section), `apps/web/src/app/(app)/generate/[id]/promotion-card.tsx` (`PromotionFields`: same, after the components section)
- Test: `apps/web/src/components/promotion/money-text.unit.test.ts`, `apps/web/src/components/promotion/money-section.unit.test.tsx`

**Interfaces — Produces (`money-text.ts`):**
- `MONEY_TITLE = 'Money (estimate)'`, `MODEL_LIMITS = 'Simple model: ignores busting, volatility and max-bet rules.'`, `NO_COST = 'no cost to you on average'`
- `FIGURE_LABEL: Record<FigureId, string>` — `headline` "Headline", `value_per_player` "Value per player (your cost)", `value_at_min_deposit` "Value at the minimum deposit", `value_at_max_bonus` "Value at the full bonus", `break_even_wagering` "Break-even wagering", `value_per_100` "Value per 100 of the basis", `total_cost` "Total cost", `per_paid_place` "Per paid place", `per_day` "Per day", `reward_range` "Per reward"
- `figureText(figure: Figure, currency: string | undefined): string` — money via `valueText('max_bonus', n, currency)` from `@betpromo/alert/format` (rounded to whole units); equal ends → one value; `low–high`; multiplier `"17x–33x"` (rounded); `bound:'up_to'` → `"up to X (wagering not stated)"` for value figures, `"up to X"` for `reward_range`; `from` → `"from X"`; `noCost` → `NO_COST`.
- `assumptionText(a: Assumption): string` — e.g. `rtp_range` slots → `"At RTP 94–97% (slots, typical)"`, live → `"At RTP 94–99.5% (live casino, typical)"`; `contribution_full` → `"Every bet counts 100% towards wagering (not stated)"`; `wagering_basis_assumed` → `"Wagering counted on the bonus (basis not stated)"`; `wagering_not_stated` → `"Wagering not stated: the upper bound is shown"`; `every_deposit` → `"If the player makes every deposit"`; `stated_prizes` → `"Sum of the stated prizes"`; `rtp_exact` → `"At RTP N%"`.
- `notCalculableText(e)` — `"Not calculable: <terms> not stated"` (field labels via `fieldLabel`), `odds_unknown` "the odds are not published", `completion_unknown` "how many players finish is unknown", `free_text` "the reward is stated only as text", `no_contribution` "these games do not count towards wagering", `not_priced` "this kind of offer is not priced".

`MoneySection({promotion})`: section with `data-testid="money"`, title `MONEY_TITLE`, one box per part (`data-money-part={at}`, title like the components box) with figure rows (`data-figure={id}`), level sub-blocks (`levelTitle`), the total row, one assumptions line (distinct texts joined by " · "), and `MODEL_LIMITS`. A part that is `not_calculable` shows its text. Uses the existing `FieldList` / `sectionLabel` / `BOX_CLASS` styles.

- [ ] **Step 1: tests:** `figureText` for: money range AMD (`"40–70 AMD"`-style per `valueText`), equal ends, multiplier `{16.67, 33.33}` → `"17x–33x"`, `up_to`, `noCost`, no currency (Review Focus 4: no code appended, no guessed code). `MoneySection` markup for a deposit-offer promotion contains `data-testid="money"`, `Value at the full bonus`, `MODEL_LIMITS`, the RTP assumption; for a missions-only promotion contains "Not calculable" and no digit-only money cell.
- [ ] **Step 2:** `pnpm exec vitest run --project unit apps/web/src/components/promotion` → FAIL.
- [ ] **Step 3:** implement and insert into both cards.
- [ ] **Step 4:** same → PASS; existing `promotion-card` / `promotion-detail` / draft-tab unit tests still PASS.

### Task 6: Money rows in "Compare all"

**Files:**
- Modify: `apps/web/src/app/(app)/compare/[vertical]/[row]/[form]/compare-table.ts` (section `'money'` appended after levels), `compare-drawer.tsx` (`SECTION_TITLE.money = MONEY_TITLE`; the `Exclude<…,'level'>` map grows), `copy.ts` only if a new string is needed
- Test: `compare-table.unit.test.ts`, `compare-drawer.unit.test.tsx`

**Behaviour:** for each `FigureId` any column has on its **on-line** components (Review Focus 2), one row `key: money.<id>`, label `FIGURE_LABEL[id]`, cell = joined `figureText` of that column's on-line parts (levels' figures prefixed by nothing — **ruling:** levels' figures and totals join with " / " like other multi-part cells). A column whose on-line parts are all `not_calculable` gets `"not calculable"` in the first money row and `undefined` elsewhere. Last row `money.assumptions`, label "Assumed", joined `assumptionText`. Then the drawer shows `MODEL_LIMITS` under the table when a money section exists.

- [ ] **Step 1: tests:** two-column table (draft deposit offer on line + competitor with an extra off-line component carrying a `prize_pool`) → rows `money.value_at_max_bonus` present, no `money.total_cost` (off-line part ignored); section order ends with `'money'`; a missions-only column shows `"not calculable"`.
- [ ] **Step 2:** run `pnpm exec vitest run --project unit "apps/web/src/app/(app)/compare"` → FAIL. **Step 3:** implement. **Step 4:** → PASS.

### Task 7: End-to-end and the phase check

**Files:**
- Create: `e2e/s10i/money.spec.ts` (reuse the S10h seed and login setup; open a line page whose seeded promotions carry priced terms — pick one from the seed used by `e2e/s10h/line-page.spec.ts`; if none carries priced terms, add the needed fields to that seed's promotion)
- Modify: `docs/phases/S10i-money-layer.md` (tick tasks)

- [ ] **Step 1: test:** on the line page, the promotion tab shows `[data-testid="money"]` with a `[data-figure]` row and the RTP assumption; "Compare all" opens and contains a `money.` row and the model-limits line.
- [ ] **Step 2:** typecheck, lint, format, unit for `packages/economics apps/web scripts/verify` → PASS.
- [ ] **Step 3:** e2e needs port 3100 free (the owner's dev server): **ask the owner before running** `pnpm verify:s10i`. Run it only on his yes.
- [ ] **Step 4:** no commit; S10i stays `todo` until the owner checks step 2 on real data.
