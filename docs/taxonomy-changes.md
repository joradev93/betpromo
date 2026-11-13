# Taxonomy changes

Owner-approved changes to the field model that go beyond `docs/02-promotion-taxonomy.html`.
That file is locked for agents (`AGENTS.md` rule 8) and says "Field names are proposals, not
final"; this file records each change, why it was made, and where it lives in code.

The code is the single source of truth: `packages/domain/src/fields.ts`.

---

## 2026-11-13 — `min_stake` added, `max_stake` made common

**Decided by:** project owner, during S01 ground-truth drafting.

| Field | Level | Kind | Meaning |
|---|---|---|---|
| `min_stake` | component, common to all types | money | The smallest **single** bet or wager that qualifies. |
| `max_stake` | component, common to all types | money | The largest **single** bet or wager allowed (for example the maximum bet while using a bonus). |

**Why:** the fixture corpus states minimum stakes on many offers ("Minimum Stake: $5 USD",
"1000 AMD minimum bet amount", "minimum eligible wager amount per spin … 100 AMD") and maximum
bets on bonus terms ("The maximum bet amount is €15"). Without a field the value survives only in
`raw_text`, the scorecard cannot test it, and offers that differ only in stake rules look identical
in comparison.

**Not covered by these fields:** cumulative requirements such as "wager a min. of €10 during the
day" or "spend £5 or more". They are a total, not a single stake, and stay in `raw_text`.

**Compatibility:** `max_stake` was already a type-specific field on `boosted_odds`,
`best_odds_guaranteed` and `profit_boost_token` with the same kind (money). Making it common does
not change those types.
