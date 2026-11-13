# S01 — Domain model, capture tool, fixture corpus — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the agent half of S01 — promotion schemas for all 43 types, the active-subset function, the capture tool, the offline corpus test layer and the `pnpm eval:corpus` scorecard — then stop at gates G1 (fixture ground truth) and G2 (boundary ratification).

**Architecture:** All schemas live in `packages/domain` and are generated from one field table (`TYPE_FIELDS`) so the 43 types cannot drift from each other. The eval harness (`scripts/eval/`) loads frozen fixtures, runs an injected parser (a stub that returns nothing in S01), and scores it. The capture tool (`tools/capture`) is a bookmarklet that downloads a JSON bundle plus a CLI that turns the bundle into a fixture directory.

**Tech Stack:** TypeScript (strict), Zod 4, Vitest 3 (`unit` and `corpus` projects), pnpm workspaces, tsx.

**Spec:** `docs/phases/S01-domain-and-corpus.md`. Read with `docs/02-promotion-taxonomy.html` (fields and types), `docs/decisions.md` (decisions 15, 16, 17, 26 and "Open — component boundaries"), `CLAUDE.md` rules 2–4, `AGENTS.md`.

## Global Constraints

- Two names, never `Promotion`: `ParsedPromotion` (parsed object, no id, no timestamps) and `PromotionRecord` (stored row wrapping one).
- 43 types: 15 cross-vertical, 11 sports, 10 casino, 2 live casino, 3 poker, 2 bingo — plus `other`, which carries the wording that failed to classify.
- `vertical` is a separate field from `type`. Values: `sports · casino · live_casino · poker · bingo · virtuals`.
- Populate only what the source states. Unknown fields are **absent** — no `null`, no `0`, no `""`, no `[]` as filler.
- `raw_text` is required and non-empty on every promotion.
- A number arriving as text (`"35"`, `"£100"`) is rejected. An unknown field is rejected, never dropped.
- `verticals[]` is derived from components and never accepted as input.
- Active subset: sports-only 26, casino-only 27 (15 cross + 10 casino + 2 live), both 38, all 43.
- Fixture layout: `fixtures/<domain>-<YYYY-MM-DD>/{page.html, meta.json, expected.json}`. `expected.json` is written by a human and is read-only for agents.
- No network in unit or corpus tests. No `.only` / `.skip`.
- No commits and no pushes without Jora's approval for that change. Each task ends with the working tree left for review, not a commit.

## Decisions this plan makes (ratify on review)

The spec says "Field names are proposals, not final" and gives no data types for type-specific fields. Fixtures (G1) will be written against these schemas, so they must be agreed **before** execution.

| # | Decision | Proposed |
|---|---|---|
| D1 | Field kinds for every type-specific field | The table in Task 3 |
| D2 | Where the human count lives | `expected.json` → `human_count` (the human writes it; `meta.json` is machine-written) |
| D3 | `other` component | `{ type: 'other', vertical, unclassified_wording: string }`, always valid, not counted in 26/27/38/43 |
| D4 | Two captures of one domain on one day | Second directory gets `-2`, third `-3`: `vbet.am-2026-11-13-2` |
| D5 | Bookmarklet delivery | Downloads `capture-<domain>-<timestamp>.json`; `pnpm capture import <file>` writes the fixture. A localhost server was rejected: Chrome's Private Network Access blocks public pages calling localhost |
| D6 | Eval matching | Promotions matched by normalised `name` (lowercase, collapsed whitespace), first unused match wins. Components matched by position inside a matched promotion |

## Open questions — answer before execution

| # | Question | Why it blocks |
|---|---|---|
| Q1 | The worked example gives `welcome_bonus` the vertical `multi`, but the vertical list has no `multi`. Add `multi`, or should that component use one of the six? | Changes the vertical enum every fixture uses |
| Q2 | Should the schema reject a type in the wrong vertical (e.g. `acca_boost` with `casino`)? Proposed: yes for sports→`sports`/`virtuals`, casino→`casino`, live→`live_casino`, poker→`poker`, bingo→`bingo`; cross types allow any | Rejecting wrong pairs catches parser errors, but `virtuals` has no types of its own in the spec |
| Q3 | Product `live_casino` on its own: proposed 17 types (15 cross + 2 live). Spec gives no number | Only the four documented counts are tested otherwise |

## Review Focus

1. **A value with a unit or symbol** (`"£100"`, `"35x"`, `"100%"`) reaching a numeric field — expect rejection. Test in Task 2.
2. **Filler values** (`null`, `""`, `[]`, `{}`) on any optional field — expect rejection; the key must be absent. Test in Task 2.
3. **Out-of-range numbers**: negative money or counts, decimal odds ≤ 1, fractional counts — expect rejection. Test in Task 2.
4. **A broken fixture directory** (missing file, malformed JSON, schema-invalid `expected.json`) — expect the corpus test to name the fixture and the reason, not crash on the first one. Test in Task 5.
5. **A parser output that does not line up** (extra promotions, missing promotions, duplicate names, fewer components) — expect missing/extra counts, no crash, no double counting. Test in Task 6.

---

## File structure

```
packages/domain/src/
  catalogue.ts          verticals, products, the 43 types by group, activeTypes()
  field-kinds.ts        FieldKind → Zod schema (money, percent, odds, count, text, …)
  fields.ts             PROMOTION_FIELDS, COMMON_COMPONENT_FIELDS, TYPE_FIELDS
  schema.ts             componentSchema, parsePromotion(), ParsedPromotion, Component
  record.ts             PromotionRecord
  index.ts              re-exports (+ existing models)
packages/parser/src/index.ts   Parser type + stubParser (returns [])
scripts/eval/
  fixtures.ts           expected.json schema, loadFixtures()
  score.ts              matching + metrics (pure)
  report.ts             scorecard text
  cli.ts                pnpm eval:corpus
tools/capture/
  bookmarklet.js        plain JS run in the page
  src/bundle.ts         bundle + meta.json schemas, fixtureDirName()
  src/cli.ts            pnpm capture import <file> | pnpm capture bookmarklet
tests/corpus/
  no-network.setup.ts   vitest setupFile for the corpus project
  network.corpus.test.ts
  fixtures.corpus.test.ts
tests/guards/capture-isolation.unit.test.ts
docs/component-boundaries.md   DRAFT
```

Tests sit next to their code as `*.unit.test.ts` except the guards and corpus tests above.

---

### Task 1: Catalogue and active subset

**Files:**
- Create: `packages/domain/src/catalogue.ts`
- Test: `packages/domain/src/catalogue.unit.test.ts`
- Modify: `packages/domain/package.json` (add `zod@^4` dependency — used from Task 2)

**Interfaces:**
- Produces:
  - `VERTICALS = ['sports','casino','live_casino','poker','bingo','virtuals'] as const`, `type Vertical`
  - `PRODUCTS = ['sports_betting','casino','live_casino','poker','bingo'] as const`, `type Product` (decision 2)
  - `TYPE_GROUPS: { cross, sports, casino, live_casino, poker, bingo }` — readonly string tuples, exact names from the taxonomy tables
  - `PROMOTION_TYPES` (the 43, flat), `type PromotionType`, `OTHER_TYPE = 'other'`, `type ComponentType = PromotionType | 'other'`
  - `activeTypes(products: readonly Product[]): ReadonlySet<PromotionType>` — cross always; `sports_betting`→sports; `casino`→casino + live_casino; `live_casino`→live_casino; `poker`→poker; `bingo`→bingo; union of all. Empty input throws.

- [ ] **Step 1: Write the failing tests**

```ts
it('has the group sizes from decision 15', () => {
  expect(TYPE_GROUPS.cross).toHaveLength(15);
  expect(TYPE_GROUPS.sports).toHaveLength(11);
  expect(TYPE_GROUPS.casino).toHaveLength(10);
  expect(TYPE_GROUPS.live_casino).toHaveLength(2);
  expect(TYPE_GROUPS.poker).toHaveLength(3);
  expect(TYPE_GROUPS.bingo).toHaveLength(2);
  expect(new Set(PROMOTION_TYPES).size).toBe(43);
  expect(PROMOTION_TYPES).not.toContain('other');
});
it.each([
  [['sports_betting'], 26],
  [['casino'], 27],
  [['sports_betting', 'casino'], 38],
  [['sports_betting', 'casino', 'live_casino', 'poker', 'bingo'], 43],
])('activeTypes(%j) has %i types', (products, n) => {
  expect(activeTypes(products as Product[]).size).toBe(n);
});
it('never lets a sports-only operator see casino types', () => {
  const s = activeTypes(['sports_betting']);
  for (const t of TYPE_GROUPS.casino) expect(s.has(t)).toBe(false);
});
it('rejects an empty product mix', () => {
  expect(() => activeTypes([])).toThrow();
});
```

Also a spot-check that names match the taxonomy exactly: `welcome_bonus`, `money_back_special`, `deposit_match_spins`, `game_show_promo`, `bad_beat_jackpot`, `bingo_room_promo` are each in the expected group.

- [ ] **Step 2: Run, expect FAIL** — `pnpm exec vitest run --project unit packages/domain/src/catalogue` → module not found.
- [ ] **Step 3: Implement `catalogue.ts`** with the constants and `activeTypes` above. Q3 decides whether `live_casino` alone is tested.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: No commit.** Leave for review.

---

### Task 2: Field kinds

**Files:**
- Create: `packages/domain/src/field-kinds.ts`
- Test: `packages/domain/src/field-kinds.unit.test.ts`

**Interfaces:**
- Produces: `type FieldKind`, `fieldSchema(kind: FieldKind): z.ZodType`, and `SAMPLE: Record<FieldKind, unknown>` (one valid value per kind, used by Task 3 tests).

| Kind | Accepts | Rejects |
|---|---|---|
| `money` | finite number ≥ 0 | strings, negatives |
| `percent` | finite number ≥ 0 (match can exceed 100) | strings, negatives |
| `multiplier` | finite number ≥ 0 (`35` means 35x) | `"35x"`, negatives |
| `odds` | decimal number > 1 | ≤ 1 |
| `count` | integer ≥ 0 | fractions |
| `boolean` | `true`/`false` | `"true"`, 0/1 |
| `text` | non-empty trimmed string | `""`, whitespace |
| `text_list` | non-empty array of `text`, no duplicates | `[]` |
| `currency` | `/^[A-Z]{3}$/` | `"gbp"`, `"£"` |
| `url` | absolute http(s) URL | relative paths |
| `date` | `YYYY-MM-DD` | other formats |
| `recurrence` | `daily · weekly · monthly · one_time` | others |
| `payout_form` | `cash · bonus · free_bet · free_spins · physical` | others |
| `wagering_applies_to` | `bonus · deposit_and_bonus · winnings · none` | others |
| `cashback_basis` | `net_loss · deposit · stake` | others |
| `contribution_map` | non-empty record of text → percent 0–100 | `{}`, values > 100 |
| `money_range` | strict `{ min?: money, max?: money }`, at least one key, min ≤ max | `{}` |
| `deposit_tiers` | non-empty list of strict `{ deposit_number: count ≥1, match_percent?: percent, max_bonus?: money }` | `[]` |
| `boost_ladder` | non-empty list of strict `{ legs: count ≥1, boost_percent: percent }` | `[]` |

`null` is rejected by every kind (Zod's default for non-nullable schemas — assert it, do not rely on it silently).

- [ ] **Step 1: Write the failing tests** — a table-driven `it.each` over every kind: `SAMPLE[kind]` parses; `null` fails; plus these named cases:

```ts
it.each(['35', '£100', '35x', '100%'])('money/percent reject text %j', (v) => {
  expect(fieldSchema('money').safeParse(v).success).toBe(false);
  expect(fieldSchema('percent').safeParse(v).success).toBe(false);
});
it('rejects filler', () => {
  expect(fieldSchema('text').safeParse('').success).toBe(false);
  expect(fieldSchema('text_list').safeParse([]).success).toBe(false);
  expect(fieldSchema('contribution_map').safeParse({}).success).toBe(false);
});
it('rejects out-of-range numbers', () => {
  expect(fieldSchema('money').safeParse(-1).success).toBe(false);
  expect(fieldSchema('odds').safeParse(1).success).toBe(false);
  expect(fieldSchema('count').safeParse(2.5).success).toBe(false);
  expect(fieldSchema('percent').safeParse(Number.NaN).success).toBe(false);
});
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `fieldSchema` and `SAMPLE`** with Zod 4 (`z.number().finite()`, `z.strictObject`, `z.enum`). No `z.coerce` anywhere.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: No commit.**

---

### Task 3: Field tables and component schema

**Files:**
- Create: `packages/domain/src/fields.ts`, `packages/domain/src/schema.ts` (component part)
- Test: `packages/domain/src/component.unit.test.ts`

**Interfaces:**
- Consumes: `TYPE_GROUPS`, `ComponentType`, `Vertical` (Task 1); `FieldKind`, `fieldSchema`, `SAMPLE` (Task 2).
- Produces:
  - `COMMON_COMPONENT_FIELDS: Record<string, FieldKind>`
  - `TYPE_FIELDS: Record<PromotionType, Record<string, FieldKind>>`
  - `componentSchema` — `z.discriminatedUnion('type', …)`, one `z.strictObject` per type = `{ type: literal, vertical: enum }` + common fields (all optional) + that type's fields (all optional). `other` adds required `unclassified_wording: text`.
  - `type Component = z.infer<typeof componentSchema>`

**Common component fields** (taxonomy "Common fields", minus the promotion-level ones):
`wagering_requirement: multiplier`, `wagering_applies_to`, `game_contribution: contribution_map`, `is_wager_free: boolean`, `max_win: money`, `min_odds: odds`, `expiry_days: count`, `eligible_sports: text_list`, `eligible_games: text_list`, `recurrence`, `recurrence_day: text`, `payout_form`.

**Type-specific fields (D1).** Names exactly as the taxonomy. Kinds by rule, exceptions listed:

| Rule | Kind | Fields |
|---|---|---|
| ends `_percent`, plus `jackpot_share` | percent | match_percent, cashback_percent, boost_percent, discount_percent, rakeback_percent, jackpot_share |
| money amounts | money | max_bonus, reward_amount, max_amount, prize_pool, entry_cost, bonus_value, max_stake, max_payout, max_refund, max_stake_covered, spin_value, qualifying_stake, free_bet_amount, seed_amount, reward_value, min_deposit, play_value, keep_winnings_cap, current_value, ticket_value |
| counts and days | count | spins_count, max_referrals, duration_days, places_paid, winners_count, min_legs, legs_lost_covered, refund_expiry_days, min_selections, token_count, expiry_days, spins_per_day, seats_available, tickets_count |
| decimal odds | odds | boosted_odds, original_odds, min_odds_per_leg |
| flags | boolean | deposit_required, progress_visible, tier_dependent, dedicated_support |
| reward form | payout_form | reward_form, bonus_form, refund_type |
| period | recurrence | frequency, payout_frequency, settlement_period, qualifying_period |
| dates | date | draw_date, must_drop_by |
| lists | text_list | markets, tasks, tiers, days_active, eligible_games |
| structured | `cashback_basis` → basis · `deposit_tiers` → deposits_covered · `boost_ladder` → boost_ladder · `money_range` → reward_range |
| everything else | text | e.g. conditions, mechanic, scoring_mechanic, format, prize, schedule, game_name, sport, event, selection, trigger_condition, … |

`TYPE_FIELDS` lists each type's fields exactly as the taxonomy row. The vertical rule from Q2 is a `superRefine` on the union, if confirmed.

- [ ] **Step 1: Write the failing tests** — generated from `TYPE_FIELDS`, so every one of the 43 types is covered:

```ts
const sampleComponent = (type: PromotionType) => ({
  type, vertical: allowedVertical(type),
  ...Object.fromEntries(Object.entries(TYPE_FIELDS[type]).map(([f, k]) => [f, SAMPLE[k]])),
});
it.each(PROMOTION_TYPES)('%s round-trips with every field set', (type) => {
  const c = sampleComponent(type);
  expect(componentSchema.parse(c)).toEqual(c);
});
it.each(PROMOTION_TYPES)('%s round-trips with only type and vertical', (type) => {
  const c = { type, vertical: allowedVertical(type) };
  expect(componentSchema.parse(c)).toEqual(c);
});
it.each(PROMOTION_TYPES)('%s rejects a wrong-typed field', (type) => {
  for (const [field, kind] of Object.entries(TYPE_FIELDS[type])) {
    const wrong = kind === 'text' || kind === 'text_list' ? 42 : '42';
    expect(componentSchema.safeParse({ ...sampleComponent(type), [field]: wrong }).success,
      `${type}.${field}`).toBe(false);
  }
});
it('rejects an unknown field instead of dropping it', () => {
  expect(componentSchema.safeParse({ type: 'cashback', vertical: 'sports', bogus: 1 }).success).toBe(false);
});
it('rejects a field that belongs to another type', () => {
  expect(componentSchema.safeParse({ type: 'cashback', vertical: 'sports', min_legs: 4 }).success).toBe(false);
});
it('accepts other with its wording and rejects other without it', () => { /* … */ });
it('has a field table entry for all 43 types and nothing else', () => {
  expect(Object.keys(TYPE_FIELDS).sort()).toEqual([...PROMOTION_TYPES].sort());
});
```

`allowedVertical(type)` is a test helper returning the group's vertical (cross → `sports`).

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement `fields.ts` and `componentSchema`.** Build the per-type strict objects in a loop over `TYPE_FIELDS`; no hand-written per-type schema.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: No commit.**

---

### Task 4: ParsedPromotion, derived verticals, PromotionRecord

**Files:**
- Modify: `packages/domain/src/schema.ts`, `packages/domain/src/index.ts`
- Create: `packages/domain/src/record.ts`
- Test: `packages/domain/src/promotion.unit.test.ts`

**Interfaces:**
- Consumes: `componentSchema` (Task 3), field kinds (Task 2).
- Produces:
  - `parsedPromotionInputSchema` — strict: `name: text` (required), `raw_text: text` (required), `components: Component[]` (min 1), optional `terms_url`, `min_deposit: money`, `currency`, `new_customers_only: boolean`, `country_restrictions: text_list`. **No `verticals` key** — strict mode rejects it.
  - `parsePromotion(input: unknown): ParsedPromotion` — validates, then adds `verticals: Vertical[]`, the distinct component verticals in `VERTICALS` order. Throws `ZodError` on invalid input.
  - `type ParsedPromotion` (output, with `verticals`)
  - `interface PromotionRecord { readonly id: string; readonly promotion: ParsedPromotion; readonly created_at: string; readonly updated_at: string }` — S04 extends it with identity fields.

- [ ] **Step 1: Write the failing tests**

```ts
const welcomePackage = { // decisions.md worked example (vertical of component 1 per Q1)
  name: 'Welcome Package', raw_text: '100% up to £100 + 50 spins + £10 free bet …',
  min_deposit: 20, currency: 'GBP', new_customers_only: true,
  components: [
    { type: 'welcome_bonus', vertical: /* Q1 */ 'casino', match_percent: 100, max_bonus: 100,
      wagering_requirement: 35, wagering_applies_to: 'bonus' },
    { type: 'free_spins', vertical: 'casino', spins_count: 50, spin_value: 0.2,
      is_wager_free: true, max_win: 100 },
    { type: 'no_deposit_bonus', vertical: 'sports', reward_amount: 10,
      reward_form: 'free_bet', min_odds: 1.5, expiry_days: 7 },
  ],
};
it('parses the worked example and derives verticals', () => {
  expect(parsePromotion(welcomePackage).verticals).toEqual(['sports', 'casino']);
});
it('rejects verticals supplied as input', () => {
  expect(() => parsePromotion({ ...welcomePackage, verticals: ['sports'] })).toThrow();
});
it('has no wagering_requirement key when none is stated', () => {
  const p = parsePromotion({ name: 'Cashback', raw_text: '10% back',
    components: [{ type: 'cashback', vertical: 'sports', cashback_percent: 10 }] });
  expect(Object.hasOwn(p.components[0]!, 'wagering_requirement')).toBe(false);
});
it.each([null, 0, ''])('rejects %j as wagering filler', (v) => { /* … */ });
it('rejects a promotion with no components, no raw_text, or an empty raw_text', () => { /* … */ });
it('rejects min_deposit as text', () => {
  expect(() => parsePromotion({ ...welcomePackage, min_deposit: '20' })).toThrow();
});
```

Note on `0`: `wagering_requirement: 0` is rejected only if the field kind forbids it. Keep `multiplier` ≥ 0 (a stated "0x" is real data); the filler test uses `null` and `''` only, and the "no key" test proves absence.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `parsedPromotionInputSchema`, `parsePromotion`, `PromotionRecord`; export from `index.ts`.
- [ ] **Step 4: Run, expect PASS.** Then `pnpm typecheck && pnpm lint`.
- [ ] **Step 5: No commit.**

---

### Task 5: Corpus layer — offline guard, fixture loader, fixture validity

**Files:**
- Create: `tests/corpus/no-network.setup.ts`, `tests/corpus/network.corpus.test.ts`, `tests/corpus/fixtures.corpus.test.ts`, `scripts/eval/fixtures.ts`, `scripts/eval/fixtures.unit.test.ts`
- Modify: `vitest.config.ts` (corpus project: `setupFiles: ['tests/corpus/no-network.setup.ts']`), root `package.json` (deps `@betpromo/domain: workspace:*`, `@betpromo/parser: workspace:*`, `@betpromo/capture: workspace:*`, `zod`)

**Interfaces:**
- Consumes: `parsePromotion` (Task 4), `metaSchema` from `@betpromo/capture` (Task 7 — if Task 7 is not done yet, define `metaSchema` in `tools/capture/src/bundle.ts` as the first step here).
- Produces:
  - `expectedFileSchema` — strict `{ human_count: count, promotions: ParsedPromotion input[] }`
  - `interface Fixture { id: string; dir: string; html: string; meta: Meta; expected: { human_count: number; promotions: ParsedPromotion[] } }`
  - `loadFixtures(root = 'fixtures'): { fixtures: Fixture[]; problems: { id: string; reason: string }[] }` — skips `fixtures/probe`; never throws for one bad directory, collects a problem instead.

- [ ] **Step 1: Write the failing tests**

`network.corpus.test.ts`:
```ts
it('blocks fetch', async () => { await expect(fetch('http://example.com')).rejects.toThrow(/network is disabled/); });
it('blocks raw sockets', () => { expect(() => net.connect(80, 'example.com')).toThrow(/network is disabled/); });
it('blocks DNS', () => { expect(() => dns.lookup('example.com', () => {})).toThrow(/network is disabled/); });
```

`fixtures.unit.test.ts` (temp dirs): a valid fixture loads; missing `expected.json`, malformed JSON, and a schema-invalid promotion each produce one `problem` naming the fixture id; one bad fixture does not hide a good one; `probe/` is ignored.

`fixtures.corpus.test.ts`:
```ts
const { fixtures, problems } = loadFixtures();
it('has at least one fixture (gate G1)', () => { expect(fixtures.length + problems.length).toBeGreaterThan(0); });
it('every fixture has page.html, meta.json and a schema-valid expected.json', () => { expect(problems).toEqual([]); });
```

- [ ] **Step 2: Run, expect FAIL** — `pnpm test:corpus` and the unit file.
- [ ] **Step 3: Implement** the setup file (replace `globalThis.fetch`, `net.Socket.prototype.connect`, `net.connect`, `dns.lookup` with functions throwing `Error('network is disabled in corpus tests')`) and `loadFixtures`.
- [ ] **Step 4: Run.** Unit and network tests PASS. `fixtures.corpus.test.ts` **FAILS on "at least one fixture"** — this is correct until G1. Do not weaken it.
- [ ] **Step 5: No commit.**

---

### Task 6: Eval harness and stub parser

**Files:**
- Modify: `packages/parser/src/index.ts`, `packages/parser/package.json` (dep `@betpromo/domain`)
- Create: `scripts/eval/score.ts`, `scripts/eval/report.ts`, `scripts/eval/cli.ts`, `scripts/eval/score.unit.test.ts`
- Modify: root `package.json` — `"eval:corpus": "tsx scripts/eval/cli.ts"`

**Interfaces:**
- Consumes: `Fixture`, `loadFixtures` (Task 5); `ParsedPromotion`, `ComponentType` (Tasks 1, 4).
- Produces:
  - `packages/parser`: `type Parser = (page: { html: string; url: string }) => Promise<ParsedPromotion[]>`; `stubParser: Parser` returns `[]`.
  - `score(expected: ParsedPromotion[], actual: ParsedPromotion[]): FixtureScore`
  - `interface FixtureScore { fieldsExpected: number; fieldsCorrect: number; componentsExpected: number; typesCorrect: number; rawTextPresent: number; promotionsMissing: number; promotionsExtra: number; confusion: Map<string, Map<string, number>>; invented: string[] }`
  - `combine(scores: FixtureScore[]): FixtureScore`, `formatScorecard(perFixture: [id, FixtureScore][], problems): string`

Scoring rules (D6):
- Match promotions by normalised `name`; first unused match wins. Unmatched expected → `promotionsMissing`, all its fields count as expected-but-wrong, its components go to confusion as `type → '(missing)'`. Unmatched actual → `promotionsExtra`, every leaf path listed in `invented`.
- Field accuracy counts every leaf in expected except `name`, `raw_text`, `type`, `verticals`. Lists of text compare as sets; objects compare deeply.
- Components matched by index. Type accuracy = same `type` at the same index.
- `invented`: every leaf path present in actual and absent in expected, as `fixtureId/promotion name/components[i].field`.
- `rawTextPresent`: matched actual promotions with non-empty `raw_text`.

- [ ] **Step 1: Write the failing tests** — hand-built expected/actual pairs:

```ts
it('scores an empty parser as 0% with every promotion missing', () => {
  const s = score([welcomePackage], []);
  expect(s.fieldsCorrect).toBe(0);
  expect(s.fieldsExpected).toBeGreaterThan(0);
  expect(s.promotionsMissing).toBe(1);
  expect(s.confusion.get('free_spins')?.get('(missing)')).toBe(1);
});
it('scores a perfect parser as 100%', () => { /* fieldsCorrect === fieldsExpected, typesCorrect === componentsExpected */ });
it('records a misclassification in the confusion matrix', () => { /* welcome_bonus → deposit_match_spins */ });
it('lists a field the source did not state as invented', () => { /* actual adds wagering_requirement */ });
it('counts extra and duplicate-name promotions once each', () => { /* review focus 5 */ });
it('compares eligible_games as a set', () => { /* order differs → still correct */ });
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `score`, `combine`, `formatScorecard`, `stubParser`, and `cli.ts` (loads fixtures, runs `stubParser` on each, prints per-fixture lines, totals, confusion matrix and invented list). The CLI **exits 0** whenever it measured; it exits 1 only if loading crashes. With no fixtures it prints `0 fixtures — corpus is empty (gate G1)` and exits 0.
- [ ] **Step 4: Run, expect PASS.** Then `pnpm eval:corpus` prints a scorecard.
- [ ] **Step 5: No commit.**

---

### Task 7: Capture tool

**Files:**
- Create: `tools/capture/bookmarklet.js`, `tools/capture/src/bundle.ts`, `tools/capture/src/cli.ts`, `tools/capture/src/bundle.unit.test.ts`, `tests/guards/capture-isolation.unit.test.ts`
- Modify: `tools/capture/src/index.ts` (export `metaSchema`, `Meta`), `tools/capture/package.json` (dep `zod`), root `package.json` — `"capture": "tsx tools/capture/src/cli.ts"`

**Interfaces:**
- Produces:
  - `bundleSchema` — strict `{ version: 1, url, captured_at: ISO datetime, viewport: { width: count, height: count }, html: text }`
  - `metaSchema` — strict `{ url, captured_at, viewport, notes?: text }`, `type Meta`
  - `fixtureDirName(url: string, capturedAt: string, existing: ReadonlySet<string>): string` — hostname without leading `www.`, UTC date; D4 suffix on collision
  - `importBundle(file: string, fixturesRoot: string, notes?: string): string` — validates, writes `page.html` (the `html` verbatim) and `meta.json`, never `expected.json`, never overwrites; returns the new directory
  - CLI: `pnpm capture import <file> [--notes "…"]`, `pnpm capture bookmarklet` (prints the `javascript:` URL built from `bookmarklet.js`)

`bookmarklet.js` builds the bundle from `location.href`, `new Date().toISOString()`, `innerWidth/innerHeight` and `document.documentElement.outerHTML` (with `<!doctype html>` prefixed), and downloads it as `capture-<host>-<timestamp>.json` via a Blob link.

- [ ] **Step 1: Write the failing tests**

```ts
it('names the directory domain-date', () => {
  expect(fixtureDirName('https://www.vbet.am/hy/promotions', '2026-11-13T09:00:00Z', new Set()))
    .toBe('vbet.am-2026-11-13');
});
it('adds -2 on collision (D4)', () => { /* existing has vbet.am-2026-11-13 → vbet.am-2026-11-13-2 */ });
it('uses the UTC date', () => { /* 2026-11-13T23:30:00-05:00 → 2026-11-14 */ });
it('writes page.html and meta.json and no expected.json', () => { /* temp dir */ });
it('refuses an invalid bundle and writes nothing', () => { /* missing html */ });
it('never overwrites an existing fixture directory', () => { /* … */ });
```

`capture-isolation.unit.test.ts`: no file under `apps/` imports `@betpromo/capture` or a path containing `tools/capture`, and no `apps/*/package.json` depends on `@betpromo/capture`. Include a non-vacuous check that the pattern matches a planted import string.

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS.** Manual check: `pnpm capture bookmarklet` prints a URL starting `javascript:`.
- [ ] **Step 5: No commit.**

---

### Task 8: Boundary draft, verify steps, stop at the gate

**Files:**
- Create: `docs/component-boundaries.md`
- Modify: `scripts/verify/steps.ts` (S01 entry), `scripts/verify/verify.unit.test.ts`, `docs/05-execution-plan.md` (S01 status), `PROGRESS.md`

- [ ] **Step 1: Write `docs/component-boundaries.md`.** Title line `DRAFT — awaiting ratification (gate G2)`. Section 1: the three settled cases from `docs/decisions.md`, each with its input wording, the expected component list as JSON, and the rule in one sentence (two components / one component with `spins_per_day` / one component with tiers). Section 2: "Cases from the corpus" — empty, with a note that it is filled after G1. Section 3: open — how tiers are represented (no tier field exists in the taxonomy for "Deposit £20 for 20 spins or £50 for 60"; raise it, do not invent one).
- [ ] **Step 2: Add the S01 verify entry** (test first: extend `verify.unit.test.ts` with `PHASE_STEPS['S01']` defined):
  1. `pnpm typecheck`, 2. `pnpm lint`, 3. `pnpm format:check`,
  4. `vitest run --project unit packages/domain packages/parser tools/capture scripts/eval tests/guards`,
  5. `pnpm test:corpus`, 6. `pnpm eval:corpus`.
- [ ] **Step 3: Run `pnpm verify:s01`.** Expected: steps 1–4 PASS, step 5 FAILS on `has at least one fixture (gate G1)`. This is the gate, not a bug.
- [ ] **Step 4: Run `pnpm verify`.** Expected: PASS (S00 only).
- [ ] **Step 5: Record the stop.** Set S01 status to `blocked` in `docs/05-execution-plan.md`. Append a `blocked` entry to `PROGRESS.md` with: what is built, test counts, `Blocked on: G1 — capture 12–15 pages (≥5 operators, all 6 verticals, all 7 page patterns, ≥3 protected sites) with hand-written expected.json and human_count; then G2 — ratify docs/component-boundaries.md.` List Q1–Q3 under open questions if still unanswered.
- [ ] **Step 6: No commit.** Report to Jora and wait.

---

## Self-review notes

- Spec coverage: domain model → Tasks 1–4; capture tool → Task 7; eval harness → Task 6; offline corpus → Task 5; boundary draft → Task 8; every "Tests owed" line maps to a test in Tasks 1, 3, 4, 5, 7. Human tasks (G1, G2) are not implemented — Task 8 stops at them.
- Type consistency: `multiplier` (Task 2) is used by `wagering_requirement` (Task 3). Fields that appear both as common and type-specific (`expiry_days`, `eligible_games`, `min_deposit` on `high_roller_bonus`) have the same kind in both places; merge them, do not duplicate.
- The tiers case (Task 8, Section 3) has no field in the taxonomy. The plan raises it instead of inventing a field.
