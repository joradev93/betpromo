# S06 Compliance Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Check one of the operator's own `ParsedPromotion`s against cited rules loaded as data, and say honestly what was flagged, what passed, what was not assessed and which jurisdictions are not covered.

**Architecture:** `packages/compliance` is pure TypeScript. Rules are JSON data validated by zod (`rules/*.json`); the operator's internal rules use the same record format and arrive as data. `checkPromotion` runs each active rule through its template (9 templates); mechanical templates never touch a model; judgement templates call an injected, lazily built `Judge`; the engine never fetches a page and never reads raw HTML. A thin `complianceForSource` gate returns nothing at all for a competitor source.

**Tech Stack:** TypeScript, zod 4, Vitest (unit only), `@betpromo/domain` (the S03 `ParsedPromotion` contract).

**Spec:** `docs/phases/S06-compliance.md`; `docs/03-compliance-rules.html` (primary); `docs/compliance-rules.md`; `docs/decisions.md` 28–30 and "Compliance scope (owner decision, 2026-11-27)"; `CLAUDE.md` rules 1, 2, 7.

## Owner decisions (proposed 2026-11-27, need approval)

| # | Decision |
|---|---|
| D1 | The spec says 22 rules (UKGC 12, MGA 10) and 11 mechanical / 7 judgement / 4 not observable, but it lists 23 rules (MGA lists 11: PPD-001..003, CC-001..008). Load all 23 as listed. The kind follows the template: 11 mechanical, 8 judgement, 4 not observable. Record the count mismatch for the G5 reviewer. |
| D2 | `UKGC-ADV-002`: the markdown calls it judgement, the HTML (primary spec) gives template `PROHIBITED_PHRASE`. Follow the HTML: it is mechanical. This is what makes the mechanical count 11. **Correction (review, 2026-11-27):** the HTML also shows the badge "judgement" for this rule; only its template is `PROHIBITED_PHRASE`. The owner re-confirmed D2 on that fact (2026-11-27). |
| D3 | `MAX_WAGERING` value `{ max, basis?, scope? }`. Component reading: any stated multiplier > max. Offer reading: the whole offer's wagering (total wagering over total bonus value). The engine does not value components; it uses bounds only: every stated multiplier ≤ max → no breach under both; every one > max and no wager-free part → breach under both; otherwise the readings can disagree → `not_assessed` (`wagering_scope_unresolved`). A wager-free part counts as 0. A part with no wagering statement is left out. If the rule names a basis (`UKGC-BON-001`: bonus, "10x the value of the bonus") and a part states another basis or none → `not_assessed` (`wagering_basis_unknown`). Nothing stated at all → `not_assessed` (`not_stated`). |
| D4 | Category map (data): UKGC `sports → betting`, `casino → casino`, `bingo → bingo`; unmapped `live_casino`, `poker`, `virtuals`, `multi`. `SINGLE_PRODUCT`: mapped categories > 1 → breach (an unmapped part cannot lower that count); else any unmapped part → `not_assessed` (`category_unmapped`); else no breach. Gap for G5: the qualifying activity ("Bet £5, …") is not a component vertical, so it is not counted — the template follows the spec ("across components"). |
| D5 | A rule with no `effective_from` (internal rules, CAP Code, MGA) applies at every date. A promotion observed before `effective_from` → `not_applicable` (`before_effective_date`), never a flag. |
| D6 | `pending` and `superseded` rules are never evaluated and produce no rows. Coverage per held jurisdiction: `covered` (all active), `partial` (some pending), `not_covered` with reason `no_ruleset` (e.g. Curaçao) or `rules_pending_review` (UKGC and MGA today). |
| D7 | Loader: every rule needs `document` and an absolute http(s) `url`; an `active` rule also needs `verified_on` and `verified_by`. `UKGC-BON-006` has no source link in the spec; its document is "derived from LCCP SRCP 5.1.1 + CAP Code rule 8.17", so its url is the LCCP link. It stays pending. |
| D8 | Interpretive conditions are encoded literally and stay pending, listed in `packages/compliance/rules/README.md` for G5: ADV-001 and MGA-CC-001 "where applicable", ADV-002 "free", ADV-003 "full cash refund", MGA-CC-003 credit wording (patterns use only words of the rule text), MGA-CC-008 "limited space", ADV-004 "not buried in footers". |
| D9 | `UKGC-BON-003` (exception to 002) runs only when `UKGC-BON-002` is a breach (`value.only_if_breach`), and gives its own soft result. It does not change the 002 result. Otherwise `not_applicable` (`exception_not_triggered`). |
| D10 | Judgement: S06 builds the judge contract and its prompt (one rule in, the same rule id out). `packages/compliance` takes no Anthropic dependency: the caller injects a model client (S09 wires the parser's existing adapter). No live model call in S06. A reply with another rule id, or evidence not found in the text → `not_assessed` (`model_answer_invalid`). |
| D11 | The engine never fetches. The caller may inject a `TermsLookup`. No `terms_url` → breach of `TERMS_REACHABLE`. A `terms_url` and no lookup → `not_assessed` (`terms_not_checked`). |
| D12 | No database table in S06. Storing results comes with S09 / S10b. The competitor gate is code: `complianceForSource({ kind: 'competitor', … })` returns `undefined` and never calls the engine. |

### Changes after the code review (2026-11-27, accepted by the owner)

- D3: a component that states nothing about wagering is unknown, not left out. 40x beside it is
  not assessed (the offer reading is unknown); 30x beside it is not assessed (that part was not
  checked). This follows "never the stricter reading" and "not assessed is not passed".
- D4: a promotion in one vertical passes `SINGLE_PRODUCT` even when that vertical is unmapped.
- D12: the source gate is an allow-list; an unknown source kind throws.

## Global Constraints

- Never invent a rule. Every result carries `rule_id` and the rule's citation, copied from the loaded record. A result is built only by constructors that take a loaded `Rule`.
- Never infer: a template reads only stated fields; an absent field is "not stated", never 0, never false.
- Not assessed ≠ passed: every rule that could not be checked returns `not_assessed` with a reason; uncovered jurisdictions are listed.
- Naming: `ParsedPromotion` / `PromotionRecord`; never `Promotion`.
- No model id in `packages/compliance` (`tests/guards/model-ids.unit.test.ts`). No network in tests. Deterministic: the observation date is an input, never `Date.now()`.
- `packages/compliance` must not import `@betpromo/parser`, `@anthropic-ai/sdk`, or call `fetch`.
- Do not touch `apps/worker`, `db/`, `packages/parser`, fixtures, or locked spec docs. Edits in `scripts/verify/*`, `docs/05-execution-plan.md`, `PROGRESS.md` stay in the S06 places only (another session edits the same files for S08).
- **No commits.** Owner rule: leave every change in the working tree and report it. The "commit" step of the skill is replaced by "leave uncommitted".

## Review Focus

1. A component with `levels` (each level its own `wagering_requirement`) — every level is checked; a 40x level breaches a 35x rule. Test in Task 3.
2. Rule data with a typo (unknown template, a value of the wrong shape, duplicate id, a regulator file using `jurisdiction: internal`) — the loader throws naming the rule id, never loads silently. Test in Task 1.
3. `PROHIBITED_PHRASE` on non-Latin text and mixed case ("RISK-FREE", "Risk free") — patterns are case-insensitive and Unicode-aware; the result quotes the matched words verbatim. Test in Task 4.
4. An operator who holds no jurisdiction and has no internal rules — report has no results and coverage says so; no crash. Test in Task 6.
5. A judge that throws or returns malformed JSON — that rule is `not_assessed` (`model_answer_invalid`), other rules still return. Test in Task 5.

---

## File structure

| File | Responsibility |
|---|---|
| `packages/compliance/package.json` | deps `@betpromo/domain`, `zod`; `"files"` not needed |
| `packages/compliance/rules/ukgc.json`, `mga.json` | the 23 rules, `status: pending` |
| `packages/compliance/rules/categories.json` | jurisdiction category map |
| `packages/compliance/rules/README.md` | format, D8 interpretation list for G5 |
| `src/rule.ts` | rule record schema, `Rule` type, `kindOf(template)` |
| `src/load.ts` | `loadRuleset`, `bundledRegulatoryRules`, `bundledCategoryMap` |
| `src/result.ts` | `RuleResult`, `Flag`, constructors |
| `src/wagering.ts` | `MAX_WAGERING` |
| `src/categories.ts` | `SINGLE_PRODUCT` |
| `src/fields.ts` | `REQUIRED_FIELD`, `CONDITIONAL_FIELD` |
| `src/phrase.ts` | `PROHIBITED_PHRASE` |
| `src/terms.ts` | `TERMS_REACHABLE`, `TermsLookup` |
| `src/judge.ts` | `COPY_JUDGEMENT`, `TERMS_JUDGEMENT`, `Judge`, `modelJudge` |
| `src/engine.ts` | `checkPromotion`, coverage |
| `src/source.ts` | `complianceForSource` |
| `src/index.ts` | public exports |
| `src/test-promotions.ts` | test-only builders (`promo`, `component`) via `parsePromotion` |

Each `src/x.ts` has `src/x.unit.test.ts`.

---

### Task 1: Rule record, loader, bundled data

**Files:** Create `rule.ts`, `load.ts`, `rules/*.json`, `rules/README.md`, `rule.unit.test.ts`, `load.unit.test.ts`; Modify `packages/compliance/package.json`.

**Interfaces — Produces:**
```ts
type Template = 'MAX_WAGERING'|'SINGLE_PRODUCT'|'REQUIRED_FIELD'|'PROHIBITED_PHRASE'|'CONDITIONAL_FIELD'
  |'TERMS_REACHABLE'|'COPY_JUDGEMENT'|'TERMS_JUDGEMENT'|'PLATFORM_BEHAVIOUR';
type Kind = 'mechanical'|'judgement'|'not_observable';
function kindOf(t: Template): Kind;
type Rule = { id; jurisdiction: string; template; value /* per template, below */; applies_to: string;
  verticals: 'all' | readonly Vertical[]; severity: 'hard'|'soft'; text; document; url;
  effective_from?: string; verified_on?: string; verified_by?: string;
  status: 'active'|'superseded'|'pending' };   // discriminated on template
interface Ruleset { readonly rules: readonly Rule[]; readonly categories: CategoryMap; byId(id): Rule | undefined }
type CategoryMap = Readonly<Record<string, { categories: readonly string[];
  map: Partial<Record<Vertical, string>>; unmapped: readonly Vertical[] }>>;
function loadRuleset(input: { regulatory?: unknown[]; internal?: unknown[]; categories?: unknown }): Ruleset;
function bundledRegulatoryRules(): unknown[];   // reads rules/ukgc.json + mga.json
function bundledCategoryMap(): unknown;
```
Values per template: `MAX_WAGERING {max>0, basis?: 'bonus'|'deposit_and_bonus'|'winnings', scope?: 'component'|'offer'}` · `SINGLE_PRODUCT {max_categories: int≥1}` · `REQUIRED_FIELD {required: string[][]}` (each inner list: any one satisfies) · `CONDITIONAL_FIELD {if: string, then: string[]}` · `PROHIBITED_PHRASE {patterns: string[], when_any?: Condition[], unless_any?: Condition[]}` with `Condition = {all: ({field, present: true} | {field, equals: string|number|boolean})[]}` and `field` a promotion field, component field or `logic.<question>` · `TERMS_REACHABLE {public_required?: boolean}` · `COPY_JUDGEMENT`/`TERMS_JUDGEMENT {only_if_breach?: string}` · `PLATFORM_BEHAVIOUR {}`. Field names are checked against the domain field catalogue and promotion keys.

- [ ] **Step 1: Write failing tests** — `load.unit.test.ts`:
  - bundled data loads: 23 rules; 12 `UKGC-*`, 11 `MGA-*`; every one `status: 'pending'`; kinds count `{mechanical: 11, judgement: 8, not_observable: 4}`; mechanical ids exactly `UKGC-BON-001, UKGC-BON-002, UKGC-BON-006, UKGC-ADV-001, UKGC-ADV-002, UKGC-ADV-003, UKGC-ADV-004, MGA-PPD-002, MGA-CC-001, MGA-CC-003, MGA-CC-008`.
  - `UKGC-BON-001`: template `MAX_WAGERING`, `value.max === 10`, `effective_from === '2026-01-19'`, `verified_on === '2026-08-20'`.
  - **MGA never inherits 10x:** no `MGA-*` rule has template `MAX_WAGERING`, and no `MGA-*` value contains a `max` key at any depth.
  - category map: `UKGC.unmapped` contains `poker` and `live_casino`; every `Vertical` is in exactly one of `map` / `unmapped`.
  - rejects, naming the id: unknown template; `MAX_WAGERING` without `max`; duplicate id; missing `url`; non-http url; regulatory rule with `jurisdiction: 'internal'`; internal rule with another jurisdiction; `active` rule without `verified_on`; unknown field name in `REQUIRED_FIELD`; an invalid regex pattern; a `SINGLE_PRODUCT` rule whose jurisdiction has no category map entry.
  - internal-only: `loadRuleset({ internal: [ACME_INT_001] })` has 1 rule and no regulatory rules.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit packages/compliance` → FAIL (module missing).
- [ ] **Step 3: Implement** schemas (zod discriminated union on `template`), `loadRuleset`, and the JSON data, copying id, severity, template, text, document, url, effective dates and verified dates from `docs/03-compliance-rules.html` exactly (UKGC BON-001..005 `effective_from: 2026-01-19`; per-rule urls as linked in the HTML; `verified_by: "research draft — needs compliance review"`). `applies_to` is the spec's check line in words. Write `rules/README.md` with the D1, D7 and D8 notes.
- [ ] **Step 4: Run** the same command → PASS.
- [ ] **Step 5:** leave uncommitted.

### Task 2: Results and citations

**Files:** Create `result.ts`, `result.unit.test.ts`.

**Interfaces — Produces:**
```ts
type NotAssessedReason = 'not_observable'|'not_stated'|'wagering_scope_unresolved'|'wagering_basis_unknown'
  |'category_unmapped'|'terms_not_checked'|'terms_text_unavailable'|'no_model'|'model_cannot_tell'|'model_answer_invalid';
type NotApplicableReason = 'before_effective_date'|'verticals_out_of_scope'|'exception_not_triggered';
interface Citation { readonly document: string; readonly url: string; readonly effective_from?: string }
type RuleResult = { rule_id; jurisdiction; template; severity; text; citation: Citation } & (
  | { outcome: 'breach'; detail: string; evidence?: string }
  | { outcome: 'no_breach' }
  | { outcome: 'not_assessed'; reason: NotAssessedReason; detail: string }
  | { outcome: 'not_applicable'; reason: NotApplicableReason });
type Flag = Extract<RuleResult, { outcome: 'breach' }>;
// The only way to build a result: each takes the loaded Rule and copies id and citation from it.
const breach: (rule: Rule, detail: string, evidence?: string) => RuleResult;
const noBreach, notAssessed, notApplicable  // same shape
```
- [ ] Test: each constructor copies `rule.id`, `rule.jurisdiction`, `rule.document`, `rule.url`, `rule.effective_from`; `evidence` absent when not given (key not present).
- [ ] Run → FAIL; implement; run → PASS; leave uncommitted.

### Task 3: Numeric and category templates (`MAX_WAGERING`, `SINGLE_PRODUCT`)

**Files:** Create `wagering.ts`, `categories.ts`, `test-promotions.ts`, tests.

**Interfaces — Produces:** `checkMaxWagering(rule, promotion): RuleResult`; `checkSingleProduct(rule, promotion, categories: CategoryMap): RuleResult`. Both consider only components in `rule.verticals`; none in scope → `notApplicable('verticals_out_of_scope')`. A component's `levels` count as separate values.

- [ ] **Tests (`wagering.unit.test.ts`)** with a rule `{max: 35}` (no basis, no scope) unless stated:
  - one component 40x → breach, detail names 40x and 35x; one component 35x → no_breach; 
  - levels 30x and 40x → breach;
  - **scope disagreement:** 40x component + wager-free (`is_wager_free: true`) component → `not_assessed` `wagering_scope_unresolved`;
  - same promotion, `scope: 'component'` → breach; `scope: 'offer'` → `not_assessed` `wagering_scope_unresolved` (offer reading undetermined without values);
  - 40x + 50x → breach (both readings agree); 20x + wager-free → no_breach;
  - no wagering stated anywhere → `not_assessed` `not_stated`;
  - rule `basis: 'bonus'`, component 8x `deposit_and_bonus` → `not_assessed` `wagering_basis_unknown`; 8x `bonus` → no_breach; 8x with no basis → `wagering_basis_unknown`.
- [ ] **Tests (`categories.unit.test.ts`)** with `UKGC-BON-002` from the bundled data (`max_categories: 1`) and the bundled map:
  - sports + casino → breach naming `betting` and `casino`; casino + casino → no_breach;
  - **poker + casino → `not_assessed` `category_unmapped`** (not a flag, not a pass); casino + live_casino → `not_assessed`;
  - sports + casino + poker → breach (two mapped categories already);
- [ ] Run → FAIL; implement (D3, D4); run → PASS; leave uncommitted.

### Task 4: Field, phrase and terms templates

**Files:** Create `fields.ts`, `phrase.ts`, `terms.ts`, tests.

**Interfaces — Produces:**
```ts
function checkRequiredField(rule, promotion): RuleResult;
function checkConditionalField(rule, promotion): RuleResult;
function checkProhibitedPhrase(rule, promotion): RuleResult;
type TermsLookup = (url: string) => Promise<{ reachable: true; public: boolean; text?: string } | { reachable: false }>;
function checkTermsReachable(rule, promotion, lookup?: TermsLookup): Promise<RuleResult>;
```
A component field is stated when the component sets it, or every one of its levels sets it.

- [ ] **Tests:**
  - REQUIRED_FIELD `required: [['wagering_requirement','is_wager_free'],['expiry_days']]`: both stated → no_breach; `expiry_days` missing on one component → breach naming `expiry_days`; promotion field `[['terms_url']]` missing → breach.
  - CONDITIONAL_FIELD `{if: 'wagering_requirement', then: ['wagering_applies_to']}`: 35x without basis → breach; with basis → no_breach; no wagering → no_breach.
  - PROHIBITED_PHRASE `UKGC-ADV-003` data (`risk[- ]?free`, unless a component has `logic.effect = stake_back` and `logic.reward_form = cash`): "RISK-FREE first bet" → breach, `evidence === 'RISK-FREE'`; same text with stake_back/cash component → no_breach; no phrase → no_breach; Armenian raw_text containing "Risk free" → breach, evidence verbatim.
  - `when_any`: `UKGC-ADV-002` "free" with `min_deposit` present → breach; without `min_deposit`/`qualifying_stake`/`deposit_required` → no_breach.
  - TERMS_REACHABLE: no `terms_url` → breach; url + no lookup → `not_assessed` `terms_not_checked`; lookup unreachable → breach; reachable but `public: false` with `public_required: true` → breach; reachable public → no_breach.
- [ ] Run → FAIL; implement; run → PASS; leave uncommitted.

### Task 5: Judgement templates and the judge contract

**Files:** Create `judge.ts`, `judge.unit.test.ts`.

**Interfaces — Produces:**
```ts
interface JudgeRequest { readonly rule: { id: string; text: string; document: string };
  readonly promotion_text: string; readonly terms_text?: string }
interface JudgeAnswer { rule_id: string; verdict: 'breach'|'no_breach'|'cannot_tell'; reason: string; evidence?: string }
interface Judge { judge(req: JudgeRequest): Promise<JudgeAnswer> }
type JudgeFactory = () => Judge;
interface JudgeModelClient { complete(req: { system: string; user: string;
  schema: Readonly<Record<string, unknown>>; maxTokens: number }): Promise<{ ok: true; text: string } | { ok: false; error: string }> }
function modelJudge(client: JudgeModelClient): Judge;   // structurally fits the parser's ModelClient
function checkJudgement(rule, promotion, ctx: { judge?: () => Judge; terms?: TermsLookup; prior: ReadonlyMap<string, RuleResult> }): Promise<RuleResult>;
```
`COPY_JUDGEMENT` sends `raw_text`; `TERMS_JUDGEMENT` sends terms text from the lookup (none → `terms_text_unavailable`). `only_if_breach` names a rule whose result in `prior` must be a breach, else `not_applicable` `exception_not_triggered`.

- [ ] **Tests:**
  - no judge factory → `not_assessed` `no_model`;
  - fake judge `breach` with evidence inside raw_text → breach carrying that evidence; `no_breach` → no_breach; `cannot_tell` → `not_assessed` `model_cannot_tell`;
  - reply with a different `rule_id` → `not_assessed` `model_answer_invalid`; evidence not in the text → same; judge throws → same;
  - `modelJudge` with a scripted client: the request's `user` contains the rule id and text exactly once and no other rule id from the bundled set; the system prompt tells the model it must not use any rule other than the one given; a malformed JSON reply makes `judge()` throw, and `checkJudgement` maps that to `model_answer_invalid`.
  - `UKGC-BON-003` with `prior` holding a 002 breach → judge called; without → `not_applicable`, judge factory never called.
- [ ] Run → FAIL; implement; run → PASS; leave uncommitted.

### Task 6: Engine and coverage

**Files:** Create `engine.ts`, `engine.unit.test.ts`, `citations.unit.test.ts`, `separation.unit.test.ts`.

**Interfaces — Produces:**
```ts
interface CheckInput { readonly promotion: ParsedPromotion; readonly observedOn: string /* YYYY-MM-DD */;
  readonly jurisdictions: readonly string[]; readonly ruleset: Ruleset;
  readonly terms?: TermsLookup; readonly judge?: JudgeFactory }
interface Coverage { readonly jurisdiction: string; readonly status: 'covered'|'partial'|'not_covered';
  readonly active_rules: number; readonly pending_rules: number; readonly reason?: 'no_ruleset'|'rules_pending_review' }
interface ComplianceReport { readonly results: readonly RuleResult[]; readonly coverage: readonly Coverage[] }
function checkPromotion(input: CheckInput): Promise<ComplianceReport>;
```
Rules in play: `active` rules of held jurisdictions plus every `internal` rule. Order: ruleset order; judgement rules after mechanical so `prior` is filled. `observedOn < effective_from` → `not_applicable` before the template runs. `PLATFORM_BEHAVIOUR` → `not_assessed` `not_observable`. The judge factory is called at most once, and only when a judgement rule reaches the model. Coverage: one entry per held jurisdiction (in input order), plus `internal` when internal rules exist.

- [ ] **Tests (`engine.unit.test.ts`)** — test rulesets activate bundled rules by copying them with `status: 'active'`, `verified_on`, `verified_by: 'test'` (the shipped data stays pending):
  - **effective date:** activated `UKGC-BON-001`, 15x on `bonus`, `observedOn: '2026-01-18'` → `not_applicable` `before_effective_date`; `'2026-01-19'` → breach.
  - **pending is dark:** bundled (pending) UKGC rules + 15x promotion, jurisdictions `['UKGC']` → `results` empty, coverage `{jurisdiction:'UKGC', status:'not_covered', reason:'rules_pending_review', pending_rules:12, active_rules:0}`.
  - **uncovered jurisdiction:** jurisdictions `['UKGC','Curacao']` → a Curaçao entry `not_covered` `no_ruleset`.
  - **internal end to end, zero regulatory rules:** `ACME-INT-001` (`MAX_WAGERING`, max 35, document "Acme promotional policy v3", url `https://acme.example/policy`, verified_by "the customer"), jurisdictions `[]`: 40x → one breach with `rule_id 'ACME-INT-001'` and that citation; 30x → no_breach; coverage `[{jurisdiction:'internal', status:'covered', …}]`.
  - **no model for mechanical:** all 11 mechanical rules activated, a judge factory that counts calls → 0 calls, 11 results; all 23 activated, no factory → the 8 judgement rules are `not_assessed` (`no_model` or `not_applicable` for BON-003), 4 are `not_observable`.
  - **poker:** activated `UKGC-BON-002`, poker + casino components → `not_assessed` `category_unmapped`.
  - superseded rule → no result; operator with no jurisdictions and no internal rules → `{results: [], coverage: []}`.
- [ ] **Test (`citations.unit.test.ts`) — no flag without a cited rule, structurally:** run `checkPromotion` with all 23 activated + `ACME-INT-001`, a fake judge that always says breach, a lookup that says unreachable, over a list of promotions built to trigger each template; for **every** result assert `ruleset.byId(result.rule_id)` exists, `result.citation` deep-equals that rule's `{document, url, effective_from}`, and `new URL(result.citation.url).protocol` is `https:` or `http:`; assert at least one breach per template except `PLATFORM_BEHAVIOUR` (so the test cannot pass empty).
- [ ] **Test (`separation.unit.test.ts`) — compliance is separate from extraction:** no file under `packages/compliance/src` (non-test) imports `@betpromo/parser` or `@anthropic-ai/sdk` or contains `fetch(`; the same stored `ParsedPromotion` re-checked with `ACME-INT-001` max 35 then max 45 gives breach then no_breach with no parser involved.
- [ ] Run → FAIL; implement; run → PASS; leave uncommitted.

### Task 7: Source gate and exports

**Files:** Create `source.ts`, `source.unit.test.ts`; Modify `index.ts`.

**Interfaces — Produces:**
```ts
type PromotionSource = { kind: 'operator_page' } | { kind: 'operator_document' } | { kind: 'generated' }
  | { kind: 'competitor'; competitor_id: string };
function complianceForSource(source: PromotionSource, promotions: readonly ParsedPromotion[],
  ctx: Omit<CheckInput, 'promotion'>): Promise<readonly ComplianceReport[] | undefined>;
```
`index.ts` exports everything above except `test-promotions.ts`.

- [ ] **Tests:** competitor source with a 40x promotion and `ACME-INT-001` → `undefined`, and the judge factory, the terms lookup and the ruleset's `rules` getter (a counting getter) are never touched; each own source kind → one report per promotion, 40x → breach.
- [ ] Run → FAIL; implement; run → PASS; leave uncommitted.

### Task 8: Acceptance wiring, docs, verify

**Files:** Modify `scripts/verify/steps.ts` (add `S06` only), `scripts/verify/verify.unit.test.ts` (one `it`), `docs/phases/S06-compliance.md` (tick tasks), `docs/05-execution-plan.md` (S06 → `done`, last), `PROGRESS.md` (append, last).

- [ ] **Step 1: Failing test** in `verify.unit.test.ts`:
```ts
it('defines S06 acceptance: static checks and the compliance unit tests, offline', () => {
  const commands = (PHASE_STEPS['S06'] ?? []).map((s) => s.command.join(' '));
  expect(commands).toEqual([
    'pnpm typecheck', 'pnpm lint', 'pnpm format:check',
    'pnpm exec vitest run --project unit packages/compliance packages/domain scripts/verify tests/guards',
  ]);
  expect((PHASE_STEPS['S06'] ?? []).every((s) => s.liveOnly !== true)).toBe(true);
});
```
- [ ] **Step 2:** add the `S06` entry to `PHASE_STEPS` (between `S05` and `S07`); run `pnpm exec vitest run --project unit scripts/verify` → PASS.
- [ ] **Step 3:** `pnpm install` (lockfile picks up the new workspace deps), then `pnpm verify:s06` → PASS.
- [ ] **Step 4:** code review (superpowers:requesting-code-review) of the whole S06 diff; fix findings; re-run `pnpm verify:s06`.
- [ ] **Step 5:** set S06 `done` in the phase table, then `pnpm verify` (full regression, needs Docker for Postgres) → PASS.
- [ ] **Step 6:** append the `PROGRESS.md` entry (format in `AGENTS.md`), tick the phase file. Leave everything uncommitted and report.
