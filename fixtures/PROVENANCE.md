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
| stake.com-…-13 | 12 promotion cards (the capture note says 13; "Wheel Wars" is only a menu link). |
| stake.com-…-13-3 | "10% uplift" not recorded: `boosted_odds` has no percent field (taxonomy gap). |
| stake.com-…-13-4 | Buy-ins "$5 to $1,000" is a range → no `entry_cost`. Series events not split into components. |
| stake.com-…-13-5 | Vertical `multi`: the page says Casino and Sportsbook. |
| vbet.com-…-13 | 12 cards excluded as non-promotions (RTP info, 2 guides, EventBook, Quick Bet, app, Telegram bot, Bet Builder, Edit Bet, Counter Offer, Cashout, affiliate commission). Many verticals are `multi` by rule. |
| vbet.com-…-13-2 | Two wagering stages (deposit x1, then bonus x35): only bonus x35 recorded. "Max payout x10 deposit" has no field. |
| vbet.com-…-13-3 | Free bet % per number of lost selections (50/75/100%) is tiered → not recorded. |
| vbet.com-…-13-5 | Backgammon, not poker. Vertical `casino` (also on the list card): no vertical exists for skill games. |
| vbet.com-…-13-4 | "up to 7%", rate = active days → no `cashback_percent` (also removed from the list card). |
| totogaming.am-…-13-3 | Five cashback tiers (2–10%) → `cashback_percent` omitted. |
| totogaming.am-…-13-4 | Max win and minimum deposit differ per deposit; `min_deposit` is the first deposit's 1,000 AMD. |
| totogaming.am-…-13-5 | Sport tab was open; the casino packages also present in the HTML are not counted. |
| daznbet.fr-…-13 | Image-only list: `promotions: []`, `human_count: 5` from what the page shows (7 cards, of which Edit Bet is a feature and BonusBets an explanation). |
| daznbet.fr-…-13-2 | "1st bet doubled, win or lose" → `cashback` with `basis: stake`, same as adjarabet Turbo Start. The second part (stake milestones) is also `cashback`/`stake`; it could be `missions_challenges`. BonusBets (non-withdrawable bet credits) → `payout_form: free_bet`. |
| daznbet.fr-…-13-3 | Substitute-scores payout → `money_back_special` (taxonomy names the "player is subbed" case). Debatable: nothing is refunded; the bet is settled as won. |
| daznbet.fr-…-13-4 | "jusqu'à 100%" grows with selections → no `boost_percent`. |
| daznbet.fr-…-13-5 | One `early_payout` component per sport (football, basketball, hockey). |
| meccabingo.com-…-13 | 13 promotions. Excluded: Carers Trust, Christmas menu, Max Promise, drinks offer, and 4 jackpot game categories (Premiere Jackpots, Jackpots at Mecca, Jackpot Session, National Bingo Game). Included: 2 land-based club offers. |
| meccabingo.com-…-13-2 | Two components: the championship (`tournament`) and 10 free tickets. |
| meccabingo.com-…-13-4 | "Bingo bonus OR free spins" cannot be expressed; both listed, plus the club voucher as `other`. |
| adjarabet.am-…-13 | Drawer over the home page; home-page content not counted. |
| promos.www.adjarabet.am-…-13 | The page calls it "100% Cashback in the form of a Freebet" → `cashback`, `basis: stake`. |
| promos.www.adjarabet.am-…-13-2 | Two leaderboards (top 20 each), Grand Bonus Draw, weekly iPhone draws, daily free tries (`mystery_reward`). Missions that earn draw tickets are treated as conditions, not components. |
| promos.www.adjarabet.am-…-13-3 | "MAXX": one multiplier leaderboard, top 10, 6 days. The daily/grand leaderboard text in the HTML is a hidden old template and is ignored. |

### G2 update — 2026-11-13

After G2 was ratified, the corpus was re-checked against `docs/component-boundaries.md` section 3.

| Fixture | Change |
|---|---|
| meccabingo.com-…-13-4, meccabingo.com-…-13 (Welcome Offer) | `choice_group: "A"` on the bingo bonus and the free spins ("… or 50 Free Spins"). The club voucher has no label: it comes with either choice. |
| totogaming.am-…-13-3 | `levels`: Բրոնզ 2%, Արծաթ 4%, Ոսկի 6%, Պլատին 8%, VIP 10% (level names as on the page). `ends_on` 2026-12-31. |
| vbet.com-…-13-3 | Unchanged: the free bet percent per level (50/75/100%) has no field on `acca_insurance`, so `levels` cannot hold it. |
| vbet.com-…-13-4 | Unchanged: "rate = number of active days" is a formula with two examples, not a list of levels. Start "04.11.2024" left out: day/month order not provable on the page. |
| promos.www.adjarabet.am-…-13-3 | `raw_text` gained the "WHAT ARE THE DATES?" block (5 phases), which it had left out. `starts_on` 2026-11-01, `ends_on` 2026-11-30. `duration_days: 6` kept: the page states "During the 6 days of the promotion" (one phase). |
| 33 other promotions (Mecca, adjarabet, Stake, Totogaming, vbet) | `starts_on` / `ends_on` from stated periods. Mecca list dates without a year ("Mon 2 Nov", "Fri 13 Nov") filled by the weekday rule; each matched only 2026 (or 2027 for "Sat 30 Jan"). Stake list "Ends … 6/10/2027" read as 10 June, proven by "11/15/2026" on the same page. |
| vbet.com-…-13-5 | Start "March 1, 01:00" left out: no year, no weekday. |
| totogaming.am-…-13-5 | `ends_on` 2026-12-31 from the sport section; the start date belongs to the casino section, which is not counted. |
| meccabingo.com-…-13 (Kong's Barrel Blast) | "Non-cash prizes valid for 24 hours": no `expiry_days`, because it covers only part of the rewards. |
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
