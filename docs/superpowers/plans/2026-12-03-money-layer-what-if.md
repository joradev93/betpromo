# Money layer step 3 — "What if" on the draft tab — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** On the draft tab, let the manager change the draft's priced terms and an exact RTP in memory, type a player count, and see the money figures and the total for those players move — without ever writing the draft.

**Architecture:** Pure helpers in `@betpromo/economics` (`what-if.ts`) list the editable terms of a promotion, apply changes to an in-memory copy and total a per-player figure over N players. A client panel on the draft tab renders inputs and reuses `MoneySection` (now taking an `EstimateContext`) on the changed copy.

**Spec:** `docs/superpowers/specs/2026-12-03-money-layer-design.md` §6 step 3 (owner said "Yes, build step 3", 2026-12-03, before checking step 2 on real data).

## Global Constraints

- Decision 32: the panel never writes the draft; no server action, no patch. Text: "Try values here. To change the draft, ask in the chat."
- The player count is typed here only and never stored.
- No guessed values: a knob starts at the draft's stated value; a term the draft does not state starts empty and stays out of the calculation until the manager types it.
- Invalid input (empty where required, negative, not a number) shows an inline error next to the input and is not applied.
- Same formulas as steps 1–2; no AI. No commits (owner rule).

## Review Focus

1. Typing into a knob must not change `draft.promotion` (the card above keeps its values) — pinned by a `withChanges` purity test.
2. A knob for a field stated only in a level changes that level, not the component — pinned in Task 1.
3. Players = 0 or empty → no total line, never "0 AMD" — pinned in Task 1 (`totalFor` returns undefined).
4. RTP "typical" vs exact: switching back to typical restores the range — pinned in Task 2 markup test of both states.

---

### Task 1: What-if helpers (`packages/economics/src/what-if.ts`, test `what-if.unit.test.ts`)

**Produces:**
```ts
export interface Knob { readonly key: string; readonly at: number; readonly level?: number; readonly field: KnobField; readonly value?: number }
export type KnobField = 'spins_count' | 'spin_value' | 'wagering_requirement' | 'match_percent' | 'max_bonus' | 'min_deposit' | 'reward_amount' | 'bonus_value' | 'cashback_percent' | 'prize_pool' | 'max_win';
export function knobsOf(promotion: ParsedPromotion): readonly Knob[];
export function withChanges(promotion: ParsedPromotion, changes: Readonly<Record<string, number>>): ParsedPromotion; // key → value; pure
export function totalFor(parts: readonly PartEstimate[], players: number): Range | undefined;
```
- `knobsOf`: per component and per level (levels' own fields), every `KnobField` the part states, in that order; plus `wagering_requirement` (no value) for deposit_offer / signup_reward / refer_a_friend / cashback parts that do not state it and are not wager-free. `key` = `${at}` or `${at}.${level}` + `:` + field.
- `totalFor`: the first per-player figure (`value_per_player`, else `value_at_max_bonus`, else `value_at_min_deposit`) of each part that has one (levels: the part's `total` if any, else none), summed, × players; `undefined` when players ≤ 0 or no figure.
- Tests: knobs of a deposit offer with spins (stated fields + values); a wager-free signup gives no wagering knob; a level field yields a level key; `withChanges` sets a component field and a level field and leaves the input object deep-equal to before; `totalFor` 2 parts × 100 players; players 0 → undefined.

### Task 2: The panel (`apps/web/src/app/(app)/compare/[vertical]/[row]/[form]/what-if-panel.tsx`, test `what-if-panel.unit.test.tsx`)

- `MoneySection` gains `context?: EstimateContext` and `title?: string` (default `MONEY_TITLE`).
- `WhatIfPanel({ promotion })`, client: one number input per knob (label = field label, plus "Level N" for level knobs; `data-knob={key}`), RTP control: "Typical range" (default) or "Exact RTP" with a range input 90–99.5 step 0.5; "Players" number input (empty by default); a "Reset" button; result = `MoneySection` on `withChanges(...)` with the RTP context and title "What if (estimate)"; when `totalFor` gives a range: "For N players: X" (`data-testid="what-if-total"`, `figureText`).
- Copy in `copy.ts`: `WHAT_IF_TITLE = 'What if'`, `WHAT_IF_SUB = 'Try values here. To change the draft, ask in the chat.'`, `WHAT_IF_PLAYERS = 'Players'`, `WHAT_IF_TYPICAL = 'Typical range'`, `WHAT_IF_EXACT = 'Exact RTP'`, `WHAT_IF_RESET = 'Reset'`, `WHAT_IF_INVALID = 'Enter a number of 0 or more'`.
- Test (static markup): knobs with their values, empty players input, sub text, no total line by default.

### Task 3: On the draft tab, then checks

- `DraftTab` renders `<WhatIfPanel promotion={draft.promotion} />` between the card and the compliance panel (`data-testid="what-if"`).
- e2e: extend `e2e/s10i/money.spec.ts` only if the S10i e2e seed has a draft; otherwise a unit test of `DraftTab` markup containing `data-testid="what-if"`.
- Checks: typecheck, lint, format, unit (`packages/economics apps/web`); browser check on the owner's running dev server (read only, typing in the panel does not write anything).
