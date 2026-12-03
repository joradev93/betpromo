# Fixture provenance

Where each part of the corpus came from. Read this before trusting any accuracy number.

## Captures (`page.html`, `meta.json`)

Captured on 2026-11-13 from the project owner's real Chrome, logged out, by Claude (AI assistant)
working through the Claude in Chrome extension with the owner watching. Each `meta.json` notes
how the page was reached (tab, popup, drawer, iframe). Nothing in `page.html` was edited.

## Ground truth (`expected.json`) — AI-drafted, NOT expert-reviewed

`docs/HUMAN-GATES.md` G1 asks for ground truth written by a person who knows gambling promotions.
No such person was available: the project owner is not a gambling-industry specialist and asked,
on 2026-11-13, for Claude to write the answers.

So every `expected.json` here was **drafted by Claude**, using these rules:

- Literal reading only: a field is set only when the page text states it (`CLAUDE.md` rule 2).
- When a promotion's mechanic is unclear from the text, its component is `other` with the wording.
- Things that are not promotions (product features, app links, guides) are not counted in
  `human_count` and not listed.
- `raw_text` is copied from the page text (via `reading.md`) without changes beyond whitespace.

### What this means for the numbers

The S03 parser will also be an AI model. Where it and the drafter misread an offer the same way,
the scorecard counts the misreading as correct. Until a domain expert has reviewed these files:

- treat field and type accuracy as **agreement with the drafter**, not as true accuracy;
- do not treat the S03 thresholds (G7) as met on this corpus alone.

### Drafting rules applied

- **Item page** (one promotion's own page): only the main, opened promotion counts. Background
  lists, teaser cards and "other promotions" links on the same page do not.
- **List page**: every promotion card counts. Product features, apps, guides, charity appeals and
  food or drink menus do not.
- **Text fields** (`trigger_condition`, `scoring_mechanic`, `room`, …) are exact phrases from the page.
- **Currency** only when stated by code (`USD`) or an unambiguous symbol (€ → EUR, £ → GBP,
  ֏ or Դ → AMD). A bare `$` is not enough.
- A value given as a range or "from X" goes in no single-value field. Per-level values go in
  `levels` when the type has a field for them (G2, `docs/component-boundaries.md` 3.1).
- Unclear mechanic → `other` with the wording. Title-only card with no stated vertical → `multi`.
- Esports is part of the sportsbook → `sports`.
- **"Up to N" money** goes in the matching `max_*` field. **"Up to N%"** goes in no single-percent
  field when the rate varies (a ladder holds it if the page gives one).
- **Name** is visible page text, never a URL slug.
- **Hidden content** (inactive tabs, closed popups, old templates still in the HTML) is ignored.
- **The same promotion on a list page and its item page** carries the same values where both state them.
- **Jackpot game categories** and land-based food, drink or service guarantees are not promotions.
  Land-based club *offers* (prizes, gifts) are counted; scope is for the owner to confirm.
- `raw_text` excludes image lines, tool markers and button labels (CLAIM BONUS, PLAY NOW, …).
- **`min_stake` / `max_stake`** (added 2026-11-13, `docs/taxonomy-changes.md`) hold a stated single
  bet limit. Cumulative requirements ("wager a min. of €10 per day", "spend £5") stay in `raw_text`.
- **G2 rules** (ratified 2026-11-13, `docs/component-boundaries.md` section 3), applied to the
  corpus after ratification:
  - `levels` for tiers inside one component; `choice_group` (`"A"`, `"B"`, …) for "one of" between
    components.
  - `duration_days` = days counted from the start of the promotion; `expiry_days` = days counted
    from crediting. Hours count only when divisible by 24.
  - Vertical from what the page shows (wording, heading, section or tab, URL path), never from
    knowledge about the operator; no signal → `multi`.
  - `starts_on` / `ends_on` only from a stated period; a date without a year gets one only when a
    stated weekday or the same promotion's dated text proves it.
  - Drafting rule (AI, not part of the G2 ratification): a numeric date whose day/month order is
    ambiguous ("04.11.2024", "6/10/2027") is filled only when another date on the same page proves
    the order ("11/15/2026" can only be month/day).

### Drafting log — judgement calls per fixture

| Fixture | Call |
|---|---|
| totogaming.am-…-13-3 | Five cashback tiers (2–10%) → `cashback_percent` omitted. |
| totogaming.am-…-13-4 | Max win and minimum deposit differ per deposit; `min_deposit` is the first deposit's 1,000 AMD. |
| totogaming.am-…-13-5 | Sport tab was open; the casino packages also present in the HTML are not counted. |
| daznbet.fr-…-13 | Image-only list: `promotions: []`, `human_count: 5` from what the page shows (7 cards, of which Edit Bet is a feature and BonusBets an explanation). |
| daznbet.fr-…-13-2 | "1st bet doubled, win or lose" → `cashback` with `basis: stake`, same as adjarabet Turbo Start. The second part (stake milestones) is also `cashback`/`stake`; it could be `missions_challenges`. BonusBets (non-withdrawable bet credits) → `payout_form: free_bet`. |
| daznbet.fr-…-13-3 | Substitute-scores payout → `money_back_special` (taxonomy names the "player is subbed" case). Debatable: nothing is refunded; the bet is settled as won. |
| daznbet.fr-…-13-4 | "jusqu'à 100%" grows with selections → no `boost_percent`. |
| daznbet.fr-…-13-5 | One `early_payout` component per sport (football, basketball, hockey). |
| adjarabet.am-…-13 | Drawer over the home page; home-page content not counted. |
| promos.www.adjarabet.am-…-13 | The page calls it "100% Cashback in the form of a Freebet" → `cashback`, `basis: stake`. |
| promos.www.adjarabet.am-…-13-2 | Two leaderboards (top 20 each), Grand Bonus Draw, weekly iPhone draws, daily free tries (`mystery_reward`). Missions that earn draw tickets are treated as conditions, not components. |
| promos.www.adjarabet.am-…-13-3 | "MAXX": one multiplier leaderboard, top 10, 6 days. The daily/grand leaderboard text in the HTML is a hidden old template and is ignored. |

### G2 update — 2026-11-13

After G2 was ratified, the corpus was re-checked against `docs/component-boundaries.md` section 3.

| Fixture | Change |
|---|---|
| totogaming.am-…-13-3 | `levels`: Բրոնզ 2%, Արծաթ 4%, Ոսկի 6%, Պլատին 8%, VIP 10% (level names as on the page). `ends_on` 2026-12-31. |
| promos.www.adjarabet.am-…-13-3 | `raw_text` gained the "WHAT ARE THE DATES?" block (5 phases), which it had left out. `starts_on` 2026-11-01, `ends_on` 2026-11-30. `duration_days: 6` kept: the page states "During the 6 days of the promotion" (one phase). |
| 33 other promotions (Mecca, adjarabet, Stake, Totogaming, vbet) | `starts_on` / `ends_on` from stated periods. Mecca list dates without a year ("Mon 2 Nov", "Fri 13 Nov") filled by the weekday rule; each matched only 2026 (or 2027 for "Sat 30 Jan"). Stake list "Ends … 6/10/2027" read as 10 June, proven by "11/15/2026" on the same page. |
| totogaming.am-…-13-5 | `ends_on` 2026-12-31 from the sport section; the start date belongs to the casino section, which is not counted. |
| daznbet.fr-…-13-2 | "30 jours suivants l'inscription" is counted from sign-up, not from the promotion start or from crediting: neither `duration_days` nor `expiry_days`. |
| all `multi` components | Re-checked against the vertical rule: no card or page shows a vertical signal; all stay `multi`. |

No component was split or merged: the corpus already followed rules 2.1–2.6.

### Endpoint fixtures — 2026-11-14 (S03, design D4)

Three `response.json` fixtures, captured with `curl` from the owner's Mac in Armenia (VPN off),
using the S02 requests (`fixtures/probe/requests.json`; vbet.am with `limit=30`, the site's own
page size; totogaming.am page 1 of 12). No sensitive data found. Scored in their own scorecard
section, without a threshold (D9). `name`, `raw_text`, `starts_on`/`ends_on` and `terms_url` are
exactly what the parser's endpoint map produces from the response; only components are judged.

| Fixture | Call |
|---|---|
| vbet.am-…-14 | 28 items, 25 promotions. Excluded as in S01 (vbet.com list): live RTP slot data, EventBook, the "share your bet" feature. Title-only items → `other` unless the title names the mechanic. "TV games" tournament → `multi` (TV games is not a vertical). Sub-On kept as in S01, `multi` (this title names no sport). `welcome_bonus` with `new_customers_only` ("for new registrants"). "Autumn Legends" and "Drops & Wins" titles name several mechanics → one component each; only slot tournaments get `casino`. |
| totogaming.am-…-14 | 12 items, all promotions; components as the S01 list (totogaming.am-…-13) for the same names; the welcome bonus vertical from each item's category label. |
| adjarabet.am-…-14 | 4 items; components and currency as the S01 drawer (adjarabet.am-…-13). |

**Review status:** AI-drafted; checked and accepted by the owner (2026-11-14).

### Ground-truth corrections approved by the owner (S03, D8)

| # | Fixture | Correction | Page text |
|---|---|---|---|
| C2 | totogaming.am-…-13-2 | `boost_ladder` gains the rungs 2 legs → 0 % and 3 legs → 0 % | "2 \| 0%", "3 \| 0%" in the Kombi Boost table |

Withdrawn: C1 (promos.www.adjarabet.am-…-13-2 name "Big League" — the page does show "BIG LEAGUE").

### Taxonomy gaps the corpus exposed

No field for: odds-boost percent on `boosted_odds`; free bet percent on `acca_insurance` (so
its levels cannot be recorded). No type for "first bet doubled win or lose". No vertical for esports or
skill games. Jackpot types are casino-only, so bingo and sports jackpots fall to `other`.

### Review status

| Status | Fixtures |
|---|---|
| AI-drafted, independently re-checked by a second AI pass (2026-11-13) | all 28 |
| Checked one by one by the project owner (not a gambling specialist), 2026-11-13 — no changes | all 28 |
| Reviewed by a gambling-promotions expert | none yet |

The second pass found 17 errors and 26 debatable points. All 17 errors were fixed. Debatable points
applied: Turbo Start and the daznbet first-bet offer as `cashback`; verticals only from page text
(stake.com and vbet.com list cards); shared values between list and item pages; Mecca jackpot
categories removed; free spins `deposit_required`; schedules on Mecca bingo rooms; Drops & Wins split.

Debatable points **not** applied, for the expert reviewer: Assurance Buteur type; Mecca £20 bingo
bonus as `max_bonus`; totogaming cashback tiers as one component; per-deposit max win; Big League
missions; min odds per selection vs overall; vbet Multiple Insurance (pays when all selections lose);
Monthly Dice recurrence; Kong's Barrel Blast 24-hour prize validity.

## Logic re-draft (2026-11-14, gate G10) — AI-drafted, approved by the owner 2026-11-14 (D8)

The 43 types were retired by gate G10 (`docs/logic-taxonomy.md`). Every component of every
`expected.json` was re-drafted: `type`, `unclassified_wording` and the reward-form fields
(`payout_form`, `reward_form`, `bonus_form`, `refund_type`) were removed mechanically; the four
logic answers were then drafted by AI agents (one per site group) from each promotion's
`raw_text`, each answer with an evidence phrase copied from that `raw_text`. The comparison row is
computed by code (`rowOf`) and is not stored. No gambling expert has reviewed the answers.

### Rules applied

- `docs/logic-taxonomy.md` section 2: plain meaning of the stated words, evidence verbatim from
  the promotion's own `raw_text`, a title counts only when its words name the logic.
- The same promotion on a list page, an endpoint and its item page gets the same answers where
  the texts state them; title-only list cards keep only what the title states (they compute to
  `unclassified`, decision 8 of the design).
- Reconciled across the four drafts:
  - `reward_form = cash` only when the words say cash or money ("cash prizes", "money prizes",
    "EXTRA CASH"); a bare prize amount or "prizes are transferred to the gaming account" states
    no form (vbet.com Monthly Dice item page: removed).
  - The word "bonus" inside a promotion's name or card title does not state the reward form
    (totogaming "Սպորտային բոնուս" [Sports bonus] pays a free bet); only a sentence about receiving
    a bonus does ("Բոնուս է գումարվում" [bonus is added], "credited ... on your bonus balance").
    Removed from vbet.am items 10, 14, 18, 24, vbet.com "CASINO WELCOME BONUS" and "REFER-A-FRIEND
    BONUS" cards, totogaming "Բոնուս դեպոզիտից" [Bonus from deposit] (list and endpoint).
  - "Express or Single type bet" (adjarabet Turbo Start) and "ton 1er pari" (daznbet, any first
    bet) are `attaches_to = any_bet`. The owner then extended `bet_and_get` to accept `any_bet`
    (G10 amendment, 2026-11-14), so both compute to `bet_and_get`.

### Census (165 components)

| Row | Components |
|---|---|
| unclassified | 63 |
| ranked_competition | 35 |
| cashback | 9 |
| instant_random_reward | 7 |
| deposit_offer | 7 |
| random_drops | 6 |
| odds_boost | 6 |
| acca_winnings_boost | 5 |
| refer_a_friend, prize_draw, paid_as_winner_on_event | 4 each |
| free_entry_games, acca_loss_refund | 3 each |
| bet_and_get | 2 |
| no_matching_row | 1 |
| stake_back_on_event | 2 |
| signup_reward, missions, loyalty, bet_loss_refund | 1 each |

`no_matching_row` (1): Mecca "FREE Candle Advent Calendar gift" (play / any_result / reward /
prize: "buy a Main Game, get a gift").

### Component changes

- Split: totogaming.am-2026-11-13 "Էքսպրես Քեշբեք | Բոնուս" — "Ընտրիր՝ Բոնուս, թե՞ Քեշբեք"
  [choose: bonus or cashback] is two components with `choice_group` "A" (cashback on accumulators,
  and a bonus whose logic the card does not state). No merges.

### Value fields added (the shared catalogue gives them a home)

| Fixture | Promotion | Field | Page words |
|---|---|---|---|
| totogaming.am-2026-11-13-5 | Սպորտային բոնուս | `min_legs` 3 | "առնվազն 3 իրադարձությունից" [at least 3 events] |
| daznbet.fr-2026-11-13-2 | stake milestones | `reward_amount` 10 | "À chaque palier de mise atteint, tu recevras 10€ de BonusBets" |
| adjarabet.am-2026-11-13, -14 | Sportpot | `prize_pool` 10000000 | "10 Million AMD Prize Pool" |
| adjarabet.am-2026-11-13, -14 | Weekly share | `recurrence` weekly | "Weekly share" |
| vbet.am-2026-11-14 | Freebet \| Predictor | `prize_pool` 20000000 | "20,000,000 ֏ ՖՐԻԲԵԹ" |
| vbet.am-2026-11-14 | Blot Sprint | `prize_pool` 7500000, `recurrence` weekly | "ՇԱԲԱԹԱԿԱՆ 7,500,000 ֏" [weekly] |
| vbet.am-2026-11-14 | Autumn Legends (3rd) | `recurrence` daily | "ՕՐԱԿԱՆ" [daily] |
| vbet.am-2026-11-14 | Drops and Wins wheel | `recurrence` weekly | "ԱՄԵՆ ՇԱԲԱԹ" [every week] |

### Judgement calls worth an expert's look

- daznbet stake milestones ("Offre Cashback", a fixed €10 per stake level) drafted as `tasks` /
  `reward` (row missions), not `share_back`.
- £675K Bingo Blizzard drafted as `rank` ("CHAMPIONSHIP", "compete for your share").
- Mecca "Everyone's A Winner" drafted as `random_pick` ("pick up a winning scratch card").
- vbet.com "SPIN GIFTS" drafted without `free_spins` ("spin" may be a wheel spin); vbet.am
  «ՍՓԻՆ ԳԻՖԹՍ» keeps `free_spins` from the spike.
- vbet.com "CASHBACK RESERVE" and vbet.am "ՔԵՇԲԵՔ ՌԵԶԵՐՎ" are `share_back` from the word cashback
  in the title (a title naming the logic, section 2.2).
- Values the catalogue still cannot hold: vbet "Multiple Insurance" free-bet percent per number of
  lost selections; vbet "maximum payout x10 your deposit"; totogaming maximum win per deposit.

## Names are never evidence (2026-11-14, G10 amendment) — approved by the owner 2026-11-14 (D8)

The owner replaced rule 2.2 of `docs/logic-taxonomy.md`: a promotion's name, title or category
label is never evidence for a logic answer. The schema now checks it: an answer's evidence must be
in the promotion's `raw_text` outside the lines that repeat its name.

- 111 answers whose only evidence was the promotion's name were removed (title-only list cards on
  vbet.com, vbet.am, totogaming list and endpoint, adjarabet; title-derived answers on Stake and
  Mecca cards; "GARANTIE PLUS : le pari qui paie ta sélection" `attaches_to`).
- Category labels: Mecca "CHAMPIONSHIP" (Bingo Blizzard list card, `earned_when = rank` removed)
  and "TOURNAMENT" (Drops & Wins: its tournament component existed only because of the label and is
  removed; Rewards Burst keeps its tournament component, whose evidence moves to the description's
  "Prize drops and tournament").
- Census after the change: 164 components; `unclassified` 115 (70%), `ranked_competition` 9,
  `deposit_offer` 7, `paid_as_winner_on_event` 4, `cashback` 4, `instant_random_reward`,
  `free_entry_games`, `prize_draw`, `odds_boost` 3 each, `bet_and_get`, `acca_winnings_boost`,
  `random_drops`, `stake_back_on_event` 2 each, `missions`, `no_matching_row`, `bet_loss_refund`,
  `signup_reward`, `acca_loss_refund` 1 each. Most list-page cards are now `unclassified` with
  `needs_item_page`: their logic is only on the promotions' own pages.

## Name lines compared by words (2026-11-14, final review) — approved by the owner 2026-11-14 (D8)

The final review found that the name check matched only lines exactly equal to the name, so a
name line with a marker or punctuation ("FREE Candle Advent Calendar gift!") still counted as
evidence. Name lines are now compared by their words. One answer was affected:

- `meccabingo.com-2026-11-13`, "FREE Candle Advent Calendar gift": `reward_form = prize` keeps its
  value; its evidence moves from the name line to the terms ("FREE Advent Calendar Gift", in "will
  receive a FREE Advent Calendar Gift").

## List pages only find promotions (2026-11-15, G10 amendment) — approved by the owner 2026-11-15 (D8)

A list page or list endpoint is only a way to find promotions; logic, amounts and terms come only
from each promotion's own page (`docs/superpowers/specs/2026-11-15-list-pages-design.md`). Every
`expected.json` now states `"page": "list"` or `"page": "item"`.

- The 9 list fixtures (`adjarabet.am-2026-11-13`, `adjarabet.am-2026-11-14`,
  `daznbet.fr-2026-11-13`, `meccabingo.com-2026-11-13`, `stake.com-2026-11-13`,
  `totogaming.am-2026-11-13`, `totogaming.am-2026-11-14`, `vbet.am-2026-11-14`,
  `vbet.com-2026-11-13`) keep `human_count` and one `{ "name" }` per promotion, in page order (124
  promotions). Removed: 124 `raw_text`, 132 components with 69 logic answers and 76 value fields,
  and 95 promotion-level fields. Names are unchanged.
- The 22 item fixtures gain `"page": "item"` and are otherwise unchanged: 32 components, 16 with
  all four answers, 16 with some answers.
- Mecca's list cards carried full descriptions; under the rule they are not used. 10 of the 13
  Mecca promotions have no item page in the corpus yet (S07 human task).

## Evidence made only of name words (2026-11-15, G10 amendment) — approved by the owner 2026-11-15 (D8)

Rule 2.2 now also rejects evidence that consists only of words of the promotion's name. One item
answer was affected:

- `stake.com-2026-11-13-3`, "LoL Worlds - Odds Boost": `effect = better_odds` keeps its value; its
  evidence moves from the name words "Odds Boost" to the description ("boosting the favourite’s
  Map 1 Winner odds by 10%").

## Same-day capture set (2026-11-14 UTC / 2026-11-15 Armenia time) — AI-drafted, approved by the owner 2026-11-15 (D8)

Captured by Claude in the owner's Chrome, logged out, each site's list page together with its
promotions' own pages: vbet.am (list + 7), totogaming.am (list + 6), meccabingo.com (list + 7),
daznbet.fr (list + 3), adjarabet.am (list + 1, item on promos.www.adjarabet.am). Not captured:
vbet.com (HTTP 403 from Armenian IPs; vbet.am used instead), sport.totogaming.am (no local-network
permission), stake.com (skipped by the owner). No personal data: only public operator and
regulator contact addresses and a public Sentry key, as in the earlier captures.

Ground truth drafted by four Claude agents (one per site group) under the same rules (G10 incl.
rules 2.2 and 2.4, component boundaries, the three reconciliation rules of the logic re-draft),
checked for schema, names on the page and traceable `raw_text`; every judgement call is in
`.superpowers/sdd/2026-11-14-logic-classification/draft-notes-*-2026-11-15.md`.

- Lists hold names only. The daznbet list states its card titles only in images, so it lists no
  name (`human_count` 5), as on 2026-11-13.
- Item pages with no promotion text: totogaming grandioza and prag-vibe (terms in images only)
  list no promotion; daznbet BonusBets (an explanation of the bonus currency) and BetEdit (a
  betting tool) are not promotions.
- New item components: 43 (corpus: 46 item pages, 75 components, 35 with all four answers).
- `totogaming.am-2026-11-14-6` (Toto League) has an 81,211-character `raw_text`, ten times the
  longest so far.

## vbet.com, meccabingo.com and stake.com removed (2026-11-15, owner decision)

Every fixture of vbet.com (`vbet.com-2026-11-13` list and its four item pages), meccabingo.com
(two list pages and ten item pages) and stake.com (one list page and four item pages), and every
parser recording of them, were removed by the owner. vbet.com returns HTTP 403 from Armenia and
stake.com is DNS-blocked there, so neither can be monitored or re-captured; meccabingo.com was
removed with them. vbet.am stays as that operator's site. The truncation case is now the longest
remaining list page, `vbet.am-2026-11-14` (25 promotions). Mentions of these sites above are kept
as the history of earlier decisions.

## Fresh ground truth from one agent run (2026-11-16, owner decision)

The owner asked for a fresh start after the parser rules changed several times. Every earlier
parser recording (`parser-runs/agent`, `acceptance`, `sample`, `archive`) was removed from the
working tree; `parser-runs/spend.json` is kept. Two full agent runs (`pnpm parse:agent`, Claude
Code subagents as the model) were then made with the current instructions. By the owner's
decision, the first run's promotions replaced the promotions of every `expected.json`
(`human_count` and `page` kept). Scoring the second run against it measures run-to-run agreement,
not accuracy against a human reading: this ground truth is AI-drafted and still needs expert
review.

## Corrections 2026-11-16 (owner decisions after runs R3/R4 and the plan review)

Two more full agent runs (R3, R4) were scored against the ground truth above (R1) and against
each other. The owner went through the differences one by one and decided each; an independent
review of the plan followed, and the owner accepted its result in full. The edits below were
applied by `scripts/eval/fixes-2026-11-16.mts`, which checks every quoted sentence, every added
text value and every logic evidence of an edited promotion against its `raw_text`, and validates
each file. Decision numbers refer to `docs/superpowers/plans/2026-11-16-s03-rule-fixes.md`.
Component numbers are positions before the edits. Removals of never-written fields and the
bundle reshape follow `docs/05-execution-plan.md` ("Ground-truth corrections (S03)", amended
2026-11-16).

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E1 | `totogaming.am-2026-11-14-5` | components 3–5 | three part components (50 spins, 50 free bets, 1,300 AMD Live Casino bonus) → one component: `multi`; registration / reward / `mixed`; `choice_group` A; `reward_amount` 6300; `max_win` 6300; `expiry_days` 7; `wagering_applies_to` winnings | decision 1; "ԵՐԵՔԸ ՄԵԿՈՒՄ / 6,300 ԴՐԱՄ ԲՈՆՈՒՍ"; "«Երեքը Մեկում» փաթեթի դեպքում նշված երեք բաժինների համար սահմանված ընդհանուր առավելագույն շահումը 6,300 ՀՀ դրամ է։"; "Բոնուսը ակտիվացնելուց հետո այն կարող է օգտագործվել 7 օրվա ընթացքում"; "Խաղարկման գումարը հաշվարկվում է բոնուսից ստացված շահումից" |
| E2 | `totogaming.am-2026-11-14-5` | c1 `token_count` | 70 → removed | decision 5a (`token_count` only for odds-boost tokens; a number of free bets stays in `raw_text`) |
| E3 | `totogaming.am-2026-11-14-5` | `country_restrictions` | absent → ["Բոնուսները հասանելի են միայն հայկական հեռախոսահամարով գրանցված օգտատերերին։"] | decision 9e; that sentence |
| E4 | `totogaming.am-2026-11-14-5` | c0–c3 `deposit_required` | absent → false | decisions 3b, Q11; "Ակցիային հնարավոր է մասնակցել առանց խաղային հաշվի վրա գումարի առկայության։" |
| E5 | `totogaming.am-2026-11-14-6` | c4 `logic.earned_when` | random_pick → level ("Ամեն անգամ, երբ հասնես նոր մակարդակ") | decision 2a; "Ամեն անգամ, երբ հասնես նոր մակարդակ, կբացվի ՋՆՋԻՐ-ՇԱՀԻՐ խաղի պատուհանը։" Market-bought cards are not part of this component |
| E6 | `totogaming.am-2026-11-14-6` | c4 `tiers` | absent → the six tier names | decision 2b-1; tier list "Մարզիկ / 0 - 800 միավոր / Առաջատար / 801 - 1500 միավոր / …" |
| E7 | `totogaming.am-2026-11-14-6` | c4 `wagering_requirement` | absent → 5 | decision 2a; "1000 դրամ բոնուս Կազինո բաժնում՝ 5 անգամ խաղարկման պայմանով" |
| E8 | `totogaming.am-2026-11-14-6` | c3, c4, c6 `tier_dependent` | absent → true | decision Q10; c3 "Ինչքան բարձր է մակարդակդ, այնքան ավելի խոշոր են մրցանակները։"; c4 "Յուրաքանչյուր վանդակի տակ, ըստ Խաղացողի մակարդակի, պարտադիր թաքնված է …"; c6 "… Լիգայի Անիվում ներկայացված են տարբեր շահումներ" |
| E9 | `totogaming.am-2026-11-14-6` | c0 `tiers` | six tier names → removed | decision 2b-1 (`tiers` never on missions) |
| E10 | `totogaming.am-2026-11-14-6` | c3 `tasks` | the first sentence of each of the six tasks → the whole entry (each continues "Վիրտուալ Սպորտ և TV Խաղեր բաժնի առաջադրանքը հաշվարկվում է …"), from the first list | decision Q13; the six entries of the first task list |
| E11 | `totogaming.am-2026-11-14-6` | c5 `reward_range` | {min 1, max 100} → removed | decision 9a (medals are points, not money) |
| E12 | `totogaming.am-2026-11-14-6` | c4 `mechanic` | removed | decision 6 (never written) |
| E13 | `daznbet.fr-2026-11-13-2` | c1 `logic`, `levels` | earned_when level → any_result ("À chaque palier de mise atteint"); attaches_to evidence → "Ces paliers correspondent au total de tes mises"; effect evidence → "tu recevras 10€ de BonusBets*"; each level gains `qualifying_stake` 100, 150, 200, 250, 300 | decision 3; "À chaque palier de mise atteint, tu recevras 10€ de BonusBets*"; "Ces paliers correspondent au total de tes mises (cote min.1.50) effectuées depuis ton inscription." |
| E14 | `promos.www.adjarabet.am-2026-11-14` | c0 `levels` | the kick table → removed | decision 4b (steps that only give kicks stay in `raw_text`) |
| E15 | `promos.www.adjarabet.am-2026-11-14` | c0 `recurrence` | daily → `qualifying_period` daily | decision 4c; "Daily Wagered Amount (AMD) \| Kick Type"; "Daily progress of reached Checkpoints will be reset" |
| E16 | `promos.www.adjarabet.am-2026-11-14` | c1 `points_system`, `rewards`, `earn_rate` | removed | decision 6 (never written) |
| E17 | `vbet.am-2026-11-14-7` | c1 `qualifying_stake` | 5000 → `min_stake` 5000 | decision 5d; "Նվազագույնը 1.5 գործակցով առնվազն 5,000 ֏ ցանկացած խաղադրույք" |
| E18 | `promos.www.adjarabet.am-2026-11-13-2` | c3, c4 `eligible_games` | absent → ["All slot games", "Crash games", "Galaxsys games"] | decision 7; "All slot games, Crash games and Galaxsys games are eligible during the promo excluding the following games:" |
| E19 | `promos.www.adjarabet.am-2026-11-13-2` | c3 `tasks` | 12 → 15: + "Wager 500,000 AMD", "Wager 1,500,000 AMD", "Wager 5,000,000 AMD" | decision Q11; "Participants are also given 3 additional missions … Wager 500,000 AMD — 1 ticket / Wager 1,500,000 AMD — 3 tickets / Wager 5,000,000 AMD — 5 tickets" |
| E20 | `promos.www.adjarabet.am-2026-11-13-2` | c4 `tasks` | 13 → 16: + "Wager 7,000,000 AMD", "Wager 20,000,000 AMD", "Wager 40,000,000 AMD" | decision Q11; "However, Participants are also given 3 additional missions … Wager 7,000,000 AMD — 1 ticket …" |
| E21 | `promos.www.adjarabet.am-2026-11-13-2` | c0 `mechanic` | removed | decision 6 (never written) |
| E22 | `totogaming.am-2026-11-14-8` | c0 `levels` | levels by legs → `boost_ladder` [{3,10}, {5,15}, {7,20}, {8,25}, {9,30}, {10,40}] (`legs`, `boost_percent`) | decision 8; "Իրադարձությունների ելքերի քանակ \| 3-4 \| 5-6 \| 7 \| 8 \| 9 \| 10–30 / Բոնուսի տոկոս /գործակից/ \| 1.1 (10%) \| 1.15 (15%) \| 1.2 (20%) \| 1.25 (25%) \| 1.3 (30%) \| 1.4 (40%)" |
| E23 | `vbet.am-2026-11-14-4` | c0, c1 `reward_range` | {max 450000} → {min 450, max 450000} | decision 9a; "450 ֏ Ֆրիբեթ 900 ֏ Ֆրիբեթ 2,250 ֏ Ֆրիբեթ …"; "ստանալ մինչև 450,000 ֏ ՖՐԻԲԵԹԵՐ" |
| E24 | `vbet.am-2026-11-14-4` | c0 `recurrence` | weekly → `qualifying_period` weekly | decision 4c; "Ստացիր 1 պտույտ՝ ակցիայի յուրաքանչյուր շաբաթվա ընթացքում կատարելով 45,000֏ ընդհանուր խաղադրույք" |
| E25 | `vbet.am-2026-11-14-4` | c1 `recurrence` | weekly → `qualifying_period` weekly | decision 4c; "Ստացիր 1 պտույտ՝ ակցիայի յուրաքանչյուր շաբաթվա ընթացքում կատարելով 450,000֏ ընդհանուր խաղադրույք" |
| E26 | `vbet.am-2026-11-14-4` | c0, c1 `mechanic` | removed | decision 6 (never written) |
| E27 | `vbet.am-2026-11-14-3` | c0 `levels[].payout_frequency` | → `settlement_period` (daily / weekly / monthly unchanged) | decision 9b; "ՕՐԱԿԱՆ \| Օրական 1 անգամ \| 20% …" |
| E28 | `totogaming.am-2026-11-13-2` | `currency` | absent → AMD | decision 9c; "Օրինակ՝ դու կատարել ես 1000 դրամ խաղադրույք …" |
| E29 | `totogaming.am-2026-11-14-5` | c2 `eligible_games` | six names → one item, the whole cell "Toto Blackjack 1 Imagine Live Blackjack Ultimate Blackjack Land of Ra Casino Hold'em Lucky Wheelionaire" | decision Q13-eg (the page separates the names only by spaces); "Լայվ Կազինո \| 6,300Դ Բոնուս \| 6,300 ՀՀ դրամ \| Toto Blackjack 1 Imagine Live Blackjack Ultimate Blackjack Land of Ra Casino Hold'em Lucky Wheelionaire" |
| E30 | `vbet.am-2026-11-14-4` | c1 `eligible_games` | two items → one item, the whole phrase "ՎԲԵԹ Կազինոյի (միայն սլոթեր) և Լայվ Կազինոյի ՓոփՕՔ Գեյմինգ/PopOK Gaming, Պասկալ Գեյմինգ/Pascal Gaming, ՔրիդՌումզ/CreedRoomz և Քիսս Գեյմինգ/Kiss Gaming մատակարարների խաղերում" | decision Q13-eg (owner read the sentence: one phrase); "… կատարելով 450,000֏ ընդհանուր խաղադրույք ՎԲԵԹ Կազինոյի (միայն սլոթեր) և Լայվ Կազինոյի …" |

Not edited, by decision: daznbet 13-2 c0 `deposit_required` (3b); adjarabet 13 c0 `min_stake`
(5d); vbet 14-7 c1 `min_odds_per_leg` (5b scope); adjarabet 13 / 14 free-bet use conditions (5b
scope); `scoring_mechanic` and `entry_mechanic` everywhere (6).

## Corrections 2026-11-27 (owner decisions after runs R5/R6)

Two more full agent runs (R5, R6) were made with the rules of 2026-11-16. Where both runs gave the
same value and the ground truth had none, the owner read the page and decided. Edited by hand;
component numbers are positions in the file.

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E31 | `totogaming.am-2026-11-14-5` | c3 `eligible_games` | absent → one item, the whole games cell "Amazons' Battle -Amusnet Maestro Galaxsys Toto Blackjack 1 – Imagine Live Blackjack- Imagine Live Ultimate Blackjack – Imagine Live Land of Ra- Imagine Live Casino Hold'em Lucky Wheelionaire" | owner, 2026-11-27 (as E29, rule I17: the cell as the reduced page shows it); "Երեքը Մեկում \| 50x50Դ անվճար պտույտ + 50x50Դ անվճար խաղադրույք + 1,300Դ Լայվ Կազինո Բոնուս \| 6,300 ՀՀ դրամ \| Amazons' Battle -Amusnet Maestro Galaxsys Toto Blackjack 1 – Imagine Live Blackjack- Imagine Live Ultimate Blackjack – Imagine Live Land of Ra- Imagine Live Casino Hold'em Lucky Wheelionaire" |

## olybet.eu and 1win.io casino capture set (2026-11-27) — AI-drafted, approved by the owner 2026-11-27 (D8)

The MVP measures only casino, live casino and `multi` components (`docs/decisions.md`, "MVP
product scope"), which left 23 components on 9 item pages. To grow that set, two new operators
were captured on 2026-11-27 by Claude in the owner's Chrome, logged out, with the local receiver
method (page bundle POSTed to 127.0.0.1, then `pnpm capture import`; Chrome's local network
access was allowed by the owner for each origin). `page.html` is unchanged except for the guest
session tokens replaced below.

| Fixture | Page |
|---|---|
| `olybet.eu-2026-11-27` | list, `/en/all-campaigns`, All tab (27 cards) |
| `olybet.eu-2026-11-27-2` … `-12` | casino welcome (`/en/casino-welcome` redirects to `/casino-offer`), refer a friend, Black Friday Special, Holiday Prize Express, Lucky Rush Leaderboards, Spinoleague 2026, Live Casino Cashback, Rewards Burst, Pragmatic Missions, 99 Royale, Drops & Wins |
| `1win.io-2026-11-27` | list, `/promotions`, all 11 cards after "Show more" |
| `1win.io-2026-11-27-2` … `-6` | Welcome Bonus, Lucky Drive, crypto tournaments, Holiday Prize Express, 3 Oaks Gaming |

- olybet item pages: the "Terms and conditions" accordion was opened before the capture, so the
  terms are visible text.
- 1win item pages are popups over the list page: a click on a card opens the promotion and the
  URL stays `https://1win.io/promotions`. The list behind the popup is background content.
- Skipped, out of the MVP scope: olybet sports (Bet Builder Challenge, Early Payout, Combo King,
  Multi bets: insured!, OlyBoost), poker (nine cards and the poker welcome offer) and the
  €20 free bet welcome offer for sports; 1win sports (PGL Major free bets, Multiple bet bonus,
  TOP Bets, 1:0 Early Payout) and poker (Rakeback, $20,000 GTD). The list fixtures still name
  every card, because a list page counts every promotion (rule 2.4).
- Data found by the import check: every olybet page embeds the visitor's guest session (no
  account) twice: a JWT in `window.jwt` (payload `brand_id`, `country_code: AM`, `session_id`)
  and the same session in `"websocketAuthToken"`. By the owner's decision both were replaced in
  all 12 olybet `page.html` files with `REDACTED-GUEST-SESSION-JWT` and
  `REDACTED-GUEST-SESSION-TOKEN`; no visible text changed. 1win pages show the public
  `business@1win.social` address and a `webTrackerClientToken` that is the same on every page (a
  public tracker key, like the Sentry key in earlier captures); both were kept. The 1win item pages also contain the text
  "Claude is active in this tab group / Open chat Dismiss", injected by the Claude in Chrome
  extension; it is outside every `raw_text` (kept, owner decision).

Ground truth drafted by Claude under the current rules (G10 with rules 2.2 and 2.4, component
boundaries, `packages/parser/src/rules.ts` and `instructions.ts`). `raw_text` is built from the
page text lines exactly as the gate builds it from `raw_lines` (markers removed, empty, image and
button lines left out); every evidence phrase was checked against it.

### Judgement calls

| Fixture | Call |
|---|---|
| olybet …-2 | Name is the banner headline "GRAB A BONUS AND START SPINNING". The banner says "MIN DEPOSIT NONE", the terms "Minimum deposit amount for the bonus is €20": `min_deposit` 20 from the terms. `eligible_games` "slot games" from "Only slot games are eligible for bonus money playthrough". "within 14 days of creating your account" counts from sign-up: no `expiry_days`. |
| olybet …-3 | Referrer reward (€50 bonus + 25 spins, given together) is one `mixed` component; the referee's deposit bonus and 25 spins are two components (the spins come only after the wagering). |
| olybet …-4 | Fixed cash per wagering level → `any_result` with `levels`; no vertical word on the page → `multi`. The answers compute to `no_matching_row` (play / any_result / reward / cash). Year 2026 from "Friday November 27th". |
| olybet …-5 | Three components: slot Collect & Win (`random_pick`), live Prize Drops (`random_in_play`), live Card Collection (`random_pick`). "Free Chips" is not one of the reward forms: `reward_form` left out on the live components. "€5,000,000+" and "€2,000,000+" are not single values. |
| olybet …-6 | No vertical word → `multi`. Two prize tables for different leaderboard groups: no `levels`, no `places_paid`. `duration_days` 318 from "for a total of 318 days". |
| olybet …-7 | `casino` from "awarded by the Casino". The Prize Multiplier Wheel only changes a won prize: a condition, not a component. No reward form stated. |
| olybet …-8 | `earned_when` left out (cashback on net losses over a period has no matching value). "up to €100 every week" → `settlement_period` weekly. "03.08.2026" has no second date that proves the order: no `starts_on`. |
| olybet …-9, …-12 | Tournament and drops are two components each; `casino` from "Play exciting slots" for both. Drops & Wins: banner €350,000 against terms €302,000 weekly, and banner end 03.03.2027 against terms 04.03.2027: neither `prize_pool` nor `ends_on`. |
| olybet …-10 | One component per mission (three), each with four levels of a fixed reward. "one week" is not written as days: no `duration_days`. |
| olybet …-11 | No amounts and no reward form on the page. |
| 1win …-2 | Two account-currency variants → `levels` with `deposits_covered` per variant; spins as their own component with the stated total 500. No currency: amounts are percentages only. |
| 1win …-3 | Three components: giveaway draw (car and other prizes), free spins by number of tickets (`levels`), 10,000 USDT to one random crypto depositor. USDT is not an ISO 4217 code and "$" is bare: no `currency`. No vertical word → `multi`. The draw components compute to `deposit_offer`, because the deposit is the entry condition and that row comes before `prize_draw`. |
| 1win …-4 | Three tournaments (week, month, season), each its own prize pool. "bets" names no product: `attaches_to` left out. `ends_on` is the popup's "Promotion will end on" date, shown in the viewer's time zone. |
| 1win …-5 | The popup does not say which mechanic belongs to slots and which to live: only `effect` is answered; one component per prize pool. Period from "11/25/2026 … to 01/13/2027". |
| 1win …-6 | `prize_pool` 10000 from the headline amount; no vertical word → `multi`. |

### Census after this set

Item fixtures 44 (was 28); components in the MVP verticals 53 (was 23): casino 37, live_casino 5,
multi 11.

**Review status:** AI-drafted; all 19 fixtures approved by the owner on 2026-11-27 (D8), as
drafted. Not reviewed by a gambling-promotions expert.

## Corrections 2026-11-27 (owner decisions after runs R7–R11)

Five full agent runs (R7–R11) were made with the rules of 2026-11-16 on the corpus with the
olybet.eu / 1win.io set. Where 4 or 5 of the 5 runs agreed with each other and not with the ground
truth, each difference was checked against the page text (`step3-draft.md` in the run folder,
quotes verified against `raw_text`); the owner approved all recommendations on 2026-11-27 ("Да, все
рекомендации"). Applied by `betPromo-s03-runs/tools/fixes-2026-11-27.mts`, which checks every quote
and every logic evidence against `raw_text` and validates each file. Component numbers are positions
in the file. Not decided: whether "Free Chips" is `free_bet` (olybet …-5 c1, c2 keep no
`reward_form`).

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E32 | olybet …-3 to …-12 (10 files) | `new_customers_only` | absent → false | "All registered OlyBet users can participate in this offer." (…-4, …-8, …-10, …-11; "clients" on …-5, …-7, …-12; …-6, …-9 the same opening); …-3 "All 18+ years old existing OlyBet clients can recommend their friends within these terms and conditions." |
| E33 | olybet …-10 | c0–c2 `logic.earned_when` | tasks → any_result ("You will receive a reward for each level you reach during the mission") | steps of a running total with a fixed reward each (as olybet …-4) |
| E34 | olybet …-10 | c0–c2 `tasks` | one sentence each → removed | owner (A2: the steps are levels, not tasks) |
| E35 | olybet …-10 | c0 `eligible_games`; c1 `levels[].qualifying_stake` | absent → ["Pragmatic Missions"]; 500, 1500, 3000, 6000 | "ELIGIBLE GAMES MISSION 1: Pragmatic Missions"; "Wagering requirement \| 500 \| 1500 \| 3,000 \| 6,000" |
| E36 | olybet …-12 | `starts_on` | 2026-03-04 → removed | "Drops & Wins will run weekly from 04.03.2026 to 04.03.2027." No date on the page proves the day/month order |
| E37 | olybet …-12 | c1 `prize_pool` | absent → 302000 | owner (C9: terms over banner); "Expected weekly prize pool: €302,000 across more than 100,000 prizes" |
| E38 | olybet …-5, …-9, …-12 | prize tables → `levels` (`condition` = prize, `winners_count` = quantity) | absent → the table rows | owner (C6); e.g. "100,000x - Quantity: 1", "€25,000 - Quantity: 1", "5 \| 1,000x bet" |
| E39 | olybet …-5 | c0–c2 `recurrence`; c0 `max_stake` | absent → weekly; 2 | "There are three (3) weekly prize drops."; "The maximum bet eligible for prize payouts is €2." |
| E40 | olybet …-3 | `country_restrictions`; `min_deposit`; c0 `min_deposit`; c0 `referrer_reward` | absent → the sentence; 20; 20; fragment → whole sentence | "You can refer friends only from the same country your OlyBet account is registered in."; "your friend needs to deposit at least €20"; "Earn €50 Casino bonus money and 25 free spins in Book of Ra or Lord of The Ocean for every friend (up to 5) who joins OlyBet and makes a deposit." |
| E41 | olybet …-3 c1, olybet …-2 c0, 1win …-2 c0 | `logic.earned_when` | any_result → removed | owner (C1: a deposit bonus has no earned_when, as the ratified deposit examples) |
| E42 | olybet …-2 | `min_deposit` | absent → 20 (c0 keeps 20) | owner (C12, decision 26: promotion level); "Minimum deposit amount for the bonus is €20." |
| E43 | olybet …-9 | c1 `is_wager_free`; c1 `logic.reward_form` | absent → true; mixed → cash ("cash wager free rewards") | "awarded as cash wager free rewards and bet multipliers"; owner (C8: bet multipliers are the size of a cash prize) |
| E44 | olybet …-11, 1win …-4 | `scoring_mechanic` | absent → the sentence | "Each successful elimination contributes to the player's progress and position in the competition."; "To participate in the Crypto Week, Crypto Month, and Crypto Season tournaments, place bets in any cryptocurrency available on the website, earn points, and climb to the top of the leaderboard." |
| E45 | olybet …-7 | c0 `deposit_required` | absent → false | owner (C10); "No additional deposits or costs are required to participate." |
| E46 | olybet …-6, 1win …-3 c1 | `vertical` | multi → casino | owner (C2: spins are a casino signal, as the ratified example "50 spins") |
| E47 | 1win …-4 | c0–c2 `logic.attaches_to`, `logic.reward_form` | absent → play ("place bets in any cryptocurrency available on the website"); cash ("10,000 USDT" / "50,000 USDT" / "200,000 USDT") | owner (C4, C3: a USDT amount is cash) |
| E48 | 1win …-5 | c0, c1 `logic.attaches_to`, `logic.earned_when` | absent → play ("Collect Christmas symbols"); random_in_play ("random prize chests") | owner (C5) |
| E49 | 1win …-6 | c0 `eligible_games` | absent → ["selected 3 Oaks Gaming titles"] | "place bets of €0.20 or more on selected 3 Oaks Gaming titles" |
| E50 | 1win …-2 | c1 `spins_count` → `levels` | 500 → 70 / 100 / 150 / 180 per deposit | "130% and 70 free spins on your first deposit - 140% and 100 free spins on your second deposit - 160% and 150 free spins on your third deposit - 170% and 180 free spins on your fourth deposit" |
| E51 | 1win …-3 | `min_deposit`; c1 `logic.earned_when`; c2 `winners_count`, `logic.reward_form` | absent → 10 (c0 keeps 10); absent → any_result ("to all participants who collected 7+ tickets"); absent → 1; absent → cash ("10,000 USDT") | "make a deposit of at least $10"; "10,000 USDT — to one random participant who made at least one cryptocurrency deposit and collected 1+ ticket" |

Not edited, by decision: olybet …-6 keeps one component with `prize_pool` 5000000 and no levels
(two prize tables; rule added to `rules.ts`, see PROGRESS.md); olybet …-8 keeps no `earned_when`
(cashback on net losses; rule added); totogaming.am-2026-11-13-4 c0 keeps `earned_when` any_result
(a stated wagering step, all runs agree).

## Corrections 2026-11-27, round 2 (owner decisions after fix round 1)

Owner approved ("approve do round 2"). Rules added in the same round: `rules.ts` (a draw whose
prizes each go to their own group of winners has one component per prize) and `instructions.ts`
(days of the week go in `days_active`; `time_window` is only hours within a day).

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E52 | 1win …-3 | new c1–c3 (draw prizes) | absent → three draw components: Rolex Datejust (winners_count 5), 14-inch MacBook Pro with an OLED touchscreen (25), iPhone Duo Star White (25); each `min_deposit` 10, attaches_to deposit | "Rolex Datejust — to 5 random participants who collect 6+ tickets in a row - 14-inch MacBook Pro with an OLED touchscreen — to 25 random participants - iPhone Duo Star White — to 25 random participants" |
| E53 | olybet …-5 | c1, c2 `logic.reward_form` | absent → free_bet ("Free Chips") | owner (Q2; was C7, open); "Players can win a share of €2,000,000+ in Free Chips across Pragmatic Play’s Roulette and Game Shows." |
| E54 | olybet …-8 | c0 `days_active` | absent → ["Tuesday to Thursday"] | "Play eligible live casino games from Tuesday to Thursday (00:00–23:59)." |

## Corrections 2026-11-27, round 3 (owner decisions after fix round 2)

Owner approved ("Yes, do round 3"). Rules added in the same round: `rules.ts` (one prize table of
a component is its levels: condition the prize, winners_count the quantity; a deposit needed to
join the whole promotion is min_deposit, and attaches_to answers a component's own condition).

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E55 | 1win …-3 | c4 (free spins), c5 (10,000 USDT) `min_deposit` | absent → 10 | owner (C12: kept on the components it conditions); "To enter the giveaway, make a deposit of at least $10" |
| E56 | 1win …-3 | c5 `prize` | absent → "10,000 USDT" | "10,000 USDT — to one random participant who made at least one cryptocurrency deposit and collected 1+ ticket" |

## Corrections 2026-11-27, round 4 (independent judge verdicts on the round-3 invented fields)

Each invented field of runs fix3-a and fix3-b was put to an independent judge agent (fresh context
per question, page text only, strict JSON answer). Owner decision: "change expected where expected
is wrong". Verdicts with quotes: `betPromo-s03-runs/review/2026-11-27/judge-round3.md`. Verdicts
that confirmed expected.json (olybet …-3 c2 attaches_to deposit; olybet …-12 places_paid not stated,
because the text says 500 prizes and the rank table pays 1000 places) changed nothing here.

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E57 | olybet …-3 | c0 (referrer) `wagering_applies_to` | absent → bonus | "you will receive €50 casino bonus money, 30x wagering req"; judge: the 30x is tied to the €50 bonus only, the referrer makes no deposit |
| E58 | olybet …-3 | c1 (referee deposit bonus) `eligible_games` | absent → ["OlyBet casino slot games"] | "All bonus money = deposit + bonus money (up to €200), must be wagered 30 times in OlyBet casino slot games." (under the Referee heading) |
| E59 | olybet …-3 | c0 (referrer) `eligible_games` | ["Book of Ra", "Lord of The Ocean"] → ["online slots", "Book of Ra", "Lord of The Ocean"] | "The bonus money can be used only in online slots, excluding the following games: …" (general terms, applies to both bonuses); the component pays bonus money and free spins, so the list covers both |

## Corrections 2026-11-27, round 5 (independent judge verdicts on the round-4 invented fields)

Same method as round 4 (one strict question per case, page text only). Owner approved ("Yes, all").
Verdicts with quotes: `betPromo-s03-runs/review/2026-11-27/judge-round4.md`. The verdict that
confirmed expected.json (olybet …-3 c2 has no min_deposit) changed nothing here.

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E60 | 1win …-2 | c0 (deposit match) `eligible_games` | absent → ["\"Bonus wagering\" category"] | "To wager your winnings, you must place bets from your bonus balance in games belonging to the "Bonus wagering" category in the Casino section → Lobby." |
| E61 | 1win …-3 | c0–c3, c5 (draw prizes) `entry_mechanic` | absent → "collect tickets daily on the Lucky Drive promotion page in the Free money section. Each ticket gives you one entry into the giveaway." | judge: the same for all five prizes; the $10 deposit is min_deposit, not part of it |
| E62 | olybet …-12 | c1 (Weekly Wheel Drops) `eligible_games` | absent → ["slots", "Gates of Olympus Roulette"] | "Play exciting slots and compete for your share of a €350,000 weekly prize pool spread across 96,900 prizes."; "Free Chips for use in Gates of Olympus Roulette awarded at a predefined value of €0.10." (games of each reward form) |
| E63 | olybet …-3 | c1 (referee deposit bonus) `min_deposit` | 20 → removed | judge: both €20 sentences are about the referrer bonus ("Once your friend has made successful 1st deposit (min €20) at OlyBet using your link you will be awarded with your Recommend a Friend bonus."); the referee section gives no minimum |

## Corrections 2026-12-03 (independent judge verdicts after the S03b live run 1)

The three invented fields left in every consensus variant of live run 1 (both passes stated them)
were put to an independent judge (one strict question per page, page text only, neutral A/B
candidates). Owner approved ("Да, примени"). Verdicts with quotes:
`betPromo-s03-runs/review/2026-12-03/judge-2026-12-03.md`; applied by
`betPromo-s03-runs/tools/fixes6-2026-12-03.mts`. The verdict that confirmed expected.json
(promos.www.adjarabet …-13-2 c4 has no winners_count: "1X Zeekr 001" is a prize quantity, a
winner count would be derived) changed nothing here. E58 (olybet …-3 c1 `eligible_games`) was
closed the same day with no change: the judge proposed both "OlyBet casino slot games" and "online
slots"; the owner kept expected.json as is.

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E64 | olybet …-8 | c0 (Live Casino Cashback) period | settlement_period weekly → recurrence weekly | "up to €100 every week"; "The promotion must be activated separately for each period (Tuesday - Thursday) to qualify for cashback."; payment is "once the campaign ends", no settlement frequency of its own |
| E65 | promos.www.adjarabet …-13-2 | c4 (Grand Bonus Draw) `draw_date` | absent → 2026-12-12 | "… will be participating in the Grand Bonus Draw, which will be held on December 12, at 20:00." |
| E66 | olybet …-8 | c0 (Live Casino Cashback) `progress_visible` | absent → true | "You can track your cashback progress in real time via the in-game promo popup." (judge round 2, high confidence; applied by `fixes7-2026-12-03.mts`) |

Round 2 (invented fields of the `fields: 'first'` variant): the judge read totogaming …-14-6 level
reward as stating no `wagering_applies_to` ("5 անգամ խաղարկման պայմանով" gives a multiplier, not the
amount it is counted on). The owner overruled it with a general principle (2026-12-03): a bonus
stated with an N-times wagering condition ("1000 AMD bonus with a 5x wagering condition", "€50 bonus,
30x wagering req") states wagering_applies_to bonus. This keeps E57 and the earlier bonus values
(olybet …-3 c0, totogaming …-13-4 c0, …-14-6 c1, vbet …-14-7 c1, …-14-8 c0) and adds E67.

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E67 | totogaming …-14-6 | c4 (level reward) `wagering_applies_to` | absent → bonus | "1000 դրամ բոնուս Կազինո բաժնում՝ 5 անգամ խաղարկման պայմանով" (1000 AMD bonus in the Casino section with a 5x wagering condition); owner principle above; applied by `fixes8-2026-12-03.mts` |

## Corrections 2026-12-03, round 3 (fields both live runs missed, where expected.json was in doubt)

Fields lost in both live runs where the parser was consistent were put to an independent judge (one
strict question per page, page text only, neutral candidates). Owner approved ("Да, примени").
Verdicts with quotes: `betPromo-s03-runs/review/2026-12-03/judge-2026-12-03.md` (round 3); applied by
`fixes9-2026-12-03.mts`. Verdicts that confirmed expected.json changed nothing here: olybet …-2 c0
`eligible_games` ["slot games"] ("Only slot games are eligible for bonus money playthrough."); olybet
…-3 c0 (referrer reward) `min_deposit` 20 and promotion `new_customers_only` false.

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E68 | promos.www.adjarabet …-13-2 | c3 (weekly Bonus Draw), c4 (Grand Bonus Draw) `tasks` | the three ticket wager steps removed from each ("Wager 500,000 / 1,500,000 / 5,000,000 AMD"; "Wager 7,000,000 / 20,000,000 / 40,000,000 AMD") | "Mission — Ticket"; "Wager more for more draw tickets": rising thresholds of one wager total that give only tickets, a condition that stays in raw_text (rules.ts) |
| E69 | olybet …-3 | promotion `min_deposit` | 20 → removed | "After creating an OlyBet account, your friend needs to deposit at least €20.": the friend's deposit that triggers the referrer's reward, not a deposit to join the whole promotion |

### Corrections 2026-12-03, round 4 (E70)

The components that did not pair in S03b live run 3 were checked against `docs/component-boundaries.md`
and put to an independent judge (page text only, neutral candidates). Owner approved ("Yes, apply E70").
Verdicts with quotes: `betPromo-s03-runs/review/2026-12-03/judge-2026-12-03.md` (round 4); analysis
`extra-components.md`; applied by `fixes10-2026-12-03.py`. Verdicts that confirmed expected.json
changed nothing here: 1win …-27-3 free spins reward `attaches_to` play; 1win …-27-2 crypto and
other-currency match tables stay one component with `levels` (rules 1.3, 3.1).

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E70 | olybet …-3 | c0 (referrer reward) | one component, `reward_form` mixed → two components: casino bonus (`bonus_value` 50, 30x on the bonus, `max_stake` 4, `expiry_days` 14, `eligible_games` ["online slots"], `referrer_reward`, `referee_reward`) and free spins (`spins_count` 25, `spin_value` 0.2, `expiry_days` 14, `eligible_games` ["Book of Ra", "Lord of The Ocean"]); both keep `min_deposit` 20 and `max_referrals` 5. The friend's match and spins move to c2 and c3 | "you will receive €50 casino bonus money, 30x wagering req, up to €4 bet + 25 free spinsin Book of Ra or Lord of The Ocean(€0.20 per spin)": two rewards with their own terms (rules 1.1, 2.2); the mixed bundle (rule 3.1) is for one option of a choice |

### Corrections 2026-12-03, round 5 (E71)

A new owner rule in `docs/logic-taxonomy.md` (footnote ³): items collected at random during play
that unlock a chest, box or wheel the player opens, picks or spins are `random_pick`. The ground
truth was split on it (olybet …-5 `random_pick`, 1win …-5 `random_in_play`); the owner chose
`random_pick` after the two passes of manual scan 7 split on the same Pragmatic Play offer on
vbet.am. olybet …-12 is unchanged: it names wheel pieces but states no wheel the player spins.

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E71 | 1win …-5 | c0, c1 `earned_when` | `random_in_play` → `random_pick` (evidence unchanged) | "Collect Christmas symbols, unlock random prize chests": the chest decides the prize (owner rule, footnote ³) |

### Corrections 2026-12-03, round 6 (E72)

Owner-approved new field `deposit_wagering_requirement` (`docs/taxonomy-changes.md`, 2026-12-03),
after usability test 8 found the deposit step of this offer lost in a product scan.

| # | Fixture | Path | Old → new | Page sentence or decision |
|---|---|---|---|---|
| E72 | totogaming …-13-4 | c0 `deposit_wagering_requirement` | absent → 5 | "Դեպոզիտի խաղարկում՝ x5" (each deposit) and "Դեպոզիտից հետո Խաղացողը պետք է … կատարի խաղադրույքներ, որոնց ընդհանուր գումարը հավասար է տվյալ դեպոզիտի գումարի հնգապատիկին (×5)": the deposit is wagered 5 times before the bonus is given; the bonus's own x5 stays `wagering_requirement` with `wagering_applies_to` bonus |
