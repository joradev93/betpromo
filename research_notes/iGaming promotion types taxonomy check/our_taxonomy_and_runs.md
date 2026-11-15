# BetPromoAI internal taxonomy, fixture ground truth and parser-run disagreements

Scope: local repository only (`/Users/macbookpro/Documents/Projects/betPromo`). All source links below are
repo-relative file paths. "GT" = ground truth (`fixtures/<id>/expected.json`). "S3" = Sonnet 5.5 corpus
run 3 (`fixtures/parser-runs/archive/sonnet-5-5-run3/<id>.json`). "OP" = Opus 5.5 run
(`fixtures/parser-runs/acceptance/full/<id>.json`). Sonnet runs 1 and 2 have no recordings (overwritten);
only their totals exist. Comparisons in sections 3–6 were produced by a scratch script that reproduces the
scorer's matching (promotions by normalised name; single-promotion pages by position; components by
position) over all 31 fixtures (28 page fixtures + 3 endpoint fixtures).

---

## 1. Taxonomy as defined (43 types, groups, allowed verticals, own fields, definitions)

### Takeaway
43 types in 6 groups (15 cross-vertical, 11 sports, 10 casino, 2 live casino, 3 poker, 2 bingo) plus a
non-counted `other` type; vertical is a separate field, but only cross-vertical types may use every
vertical (including `multi`) — every other group is locked to its own vertical(s), which forces
e.g. `freeroll` to `poker`, and all jackpot / wheel / drop types to `casino`.

### Cited Findings

**Structure and allowed verticals**
- The taxonomy replaces a sports-only 16-type list; "a promotion is one offer with many components, each component carries its own vertical alongside its type". — [docs/02-promotion-taxonomy.html](docs/02-promotion-taxonomy.html)
- Verticals in code: `sports, casino, live_casino, poker, bingo, virtuals, multi`. `multi` = "a component that applies to more than one product and does not say which" (ratified 2026-11-13, S01 Q1); the taxonomy HTML lists only six verticals ("sports · casino · live_casino · poker · bingo · virtuals") though its own worked example uses `welcome_bonus multi`. — [packages/domain/src/catalogue.ts](packages/domain/src/catalogue.ts); [docs/02-promotion-taxonomy.html](docs/02-promotion-taxonomy.html)
- Allowed verticals per group (schema-enforced): `cross: all 7 (incl. multi)`, `sports: ['sports','virtuals']`, `casino: ['casino']`, `live_casino: ['live_casino']`, `poker: ['poker']`, `bingo: ['bingo']`. — [packages/domain/src/schema.ts](packages/domain/src/schema.ts) (`ALLOWED_VERTICALS`)
- `other` "Carries wording that failed to classify. Not one of the 43 and never counted in a subset." Its schema allows only `type`, `vertical` (any of 7), `unclassified_wording`, optional `choice_group` — no other fields (so e.g. a prize pool on an `other` card cannot be recorded). — [packages/domain/src/catalogue.ts](packages/domain/src/catalogue.ts); [packages/domain/src/schema.ts](packages/domain/src/schema.ts)
- Taxonomy HTML: "Plan for an other type that captures the wording and flags it for review, so a novel promotion is visibly unclassified rather than forced into the nearest wrong box." — [docs/02-promotion-taxonomy.html](docs/02-promotion-taxonomy.html)
- Active subset: product `casino` switches on casino + live_casino groups; sports-only 26 types, casino-only 27, live-casino-only 17, sports+casino 38, all 43. — [packages/domain/src/catalogue.ts](packages/domain/src/catalogue.ts)
- Taxonomy names its own near-neighbour risk: "a welcome bonus that includes spins versus deposit_match_spins; a leaderboard versus a tournament; a free bet versus a risk-free bet." — [docs/02-promotion-taxonomy.html](docs/02-promotion-taxonomy.html)
- Common component fields (any type): `wagering_requirement, wagering_applies_to, game_contribution, is_wager_free, max_win, min_odds, expiry_days, eligible_sports, eligible_games, recurrence, recurrence_day, payout_form, min_stake, max_stake, duration_days, choice_group` (+ structural `levels`). Promotion-level: name, raw_text, currency, min_deposit, new_customers_only, country_restrictions, terms_url, starts_on, ends_on. — [packages/domain/src/fields.ts](packages/domain/src/fields.ts); [docs/taxonomy-changes.md](docs/taxonomy-changes.md)
- Owner-approved additions beyond the HTML: `min_stake` (common), `max_stake` made common, `duration_days` made common, `levels`, `choice_group`, `starts_on`/`ends_on`. — [docs/taxonomy-changes.md](docs/taxonomy-changes.md)
- Enum values: `payout_form` = cash · bonus · free_bet · free_spins · physical; `recurrence` = daily · weekly · monthly · one_time; `wagering_applies_to` = bonus · deposit_and_bonus · winnings · none; cashback `basis` = net_loss · deposit · stake. — [docs/02-promotion-taxonomy.html](docs/02-promotion-taxonomy.html)

**Type catalogue.** "HTML note" = Notes column of the taxonomy tables ([docs/02-promotion-taxonomy.html](docs/02-promotion-taxonomy.html)). "Model definition" = one-line text sent to the parser ([packages/parser/src/descriptions.ts](packages/parser/src/descriptions.ts)). Own fields from [packages/domain/src/fields.ts](packages/domain/src/fields.ts) (`TYPE_FIELD_NAMES`). Allowed verticals from [packages/domain/src/schema.ts](packages/domain/src/schema.ts).

| # | Type | Group | Allowed verticals | Own fields | HTML note | Model definition (descriptions.ts) |
|---|---|---|---|---|---|---|
| 1 | welcome_bonus | cross | all + multi | match_percent, max_bonus, deposits_covered | "Deposit match on signup. deposits_covered handles '100% first, 50% second, 25% third'." | "a bonus for new customers when they sign up or make their first deposit(s)…" |
| 2 | no_deposit_bonus | cross | all + multi | reward_amount, spins_count, reward_form | "Reward without depositing. Can be cash, bonus, free bet or spins — hence payout_form." | "a reward without any deposit (cash, bonus, free bet or spins)" |
| 3 | reload_bonus | cross | all + multi | match_percent, max_bonus, frequency | "Recurring deposit match for existing customers." | "a recurring deposit match for existing customers" |
| 4 | cashback | cross | all + multi | cashback_percent, max_amount, basis, settlement_period | "basis is net_loss, deposit or stake — three very different offers often described the same way." | "money back as a share of losses, deposits or stakes; basis net_loss, deposit or stake ('first bet refunded or doubled win or lose' is basis stake)" |
| 5 | refer_a_friend | cross | all + multi | referrer_reward, referee_reward, conditions, max_referrals | — | "a reward for bringing in a new customer" |
| 6 | loyalty_vip | cross | all + multi | points_system, tiers, rewards, earn_rate | "Structural rather than numeric." | "a loyalty or VIP programme with tiers, points and rewards" |
| 7 | leaderboard | cross | all + multi | scoring_mechanic, prize_pool, duration_days, places_paid | "Ranked by activity. No entry, no elimination." | "players ranked by their activity (points, wins, multipliers) and paid by place; no entry fee, no elimination" |
| 8 | tournament | cross | all + multi | format, prize_pool, entry_cost, duration_days, places_paid | "Distinct from a leaderboard: has entry and a defined format. Covers slot tournaments and poker events alike." | "a competition with an entry and a defined format (slot tournaments, poker events, series), usually with a prize pool" |
| 9 | prize_draw | cross | all + multi | entry_mechanic, prize, draw_date, winners_count | "Raffle. Prize is often physical — a car, a trip, a console." | "a raffle: entries or tickets, then prizes drawn (often physical…)" |
| 10 | missions_challenges | cross | all + multi | tasks, reward, duration_days, progress_visible | "Complete a set of objectives for a reward." | "a set of tasks or objectives to complete for a reward" |
| 11 | calendar_promo | cross | all + multi | calendar_type, duration_days, reward_pattern | "Advent calendars, daily-reward calendars." | "an advent or daily-reward calendar" |
| 12 | payment_method_bonus | cross | all + multi | method, bonus_value, bonus_form | "Extra for depositing via a specific method — crypto, an e-wallet, a local scheme." | "extra for depositing with a specific payment method" |
| 13 | happy_hour | cross | all + multi | time_window, boost_type, boost_value, days_active | "Time-windowed boost. Common in emerging markets." | "a boost during a stated time window" |
| 14 | birthday_bonus | cross | all + multi | reward, conditions, tier_dependent | "Small but near-universal." | "a reward on the customer's birthday" |
| 15 | event_promotion | cross | all + multi | linked_event, mechanic, duration_days | "Tied to a named event. In casino this means a provider network event, not a match." | "a promotion tied to a named event (a match, a tournament, a provider network event)" |
| 16 | boosted_odds | sports | sports, virtuals | boosted_odds, original_odds, sport, event, selection, max_stake | "Enhanced price on a specific selection. Usually short-lived." | "an enhanced price on a specific selection the operator picks" |
| 17 | acca_boost | sports | sports, virtuals | min_legs, boost_percent, min_odds_per_leg, max_payout, boost_ladder | "boost_ladder covers '5% at 4 legs, 10% at 5, 25% at 8'." | "extra winnings on accumulators (multiples) that grow with the number of legs" |
| 18 | acca_insurance | sports | sports, virtuals | min_legs, refund_type, legs_lost_covered, max_refund | "Money back if one leg lets you down." | "money back or a free bet when an accumulator loses by one leg or more" |
| 19 | risk_free_bet | sports | sports, virtuals | max_stake_covered, refund_type, refund_expiry_days | "First bet refunded if it loses." | "the first bet refunded if it loses" |
| 20 | money_back_special | sports | sports, virtuals | trigger_condition, refund_type, max_refund, sport | "Market-specific refund — 'money back if it's a bore draw', 'refund if your player is subbed'." | "a refund, or the bet paid, when a stated event in the match happens (a bore draw, a player subbed, a substitute scores, a lead lost)" |
| 21 | early_payout | sports | sports, virtuals | trigger_condition, sport, markets | "Paid out early when a condition is met — a two-goal lead." | "a bet paid out as won early when a stated condition is met (a two-goal lead)" |
| 22 | bet_builder_boost | sports | sports, virtuals | min_selections, boost_percent, max_payout | "Boost on same-game multiples." | "a boost on same-game multiples (bet builder)" |
| 23 | live_bet_bonus | sports | sports, virtuals | in_play_condition, bonus_type, sport | "Triggered by something happening during play." | "a bonus triggered by something happening during in-play betting" |
| 24 | best_odds_guaranteed | sports | sports, virtuals | markets, applies_from, max_stake | "Standard in UK racing." | "paid at the better of the taken price and the starting price" |
| 25 | free_bet_club | sports | sports, virtuals | qualifying_stake, free_bet_amount, qualifying_period, frequency | "'Stake £25 a week, get a £5 free bet.' A recurring retention structure, not a one-off free bet." | "a recurring free bet for staking a stated amount each period" |
| 26 | profit_boost_token | sports | sports, virtuals | boost_percent, max_stake, token_count, expiry_days | "Tokens applied to a bet of the user's choosing. Different from boosted odds, which the operator picks." | "tokens that boost the profit of a bet the customer chooses" |
| 27 | free_spins | casino | casino | spins_count, spin_value, eligible_games, deposit_required, spins_per_day | "The single most common casino promotion." | "free spins on slot games" |
| 28 | deposit_match_spins | casino | casino | match_percent, max_bonus, spins_count, spin_value | "The standard casino welcome package. Distinct from a plain welcome bonus because the spins carry their own terms." | "a deposit match that comes with spins carrying their own terms" |
| 29 | wager_free_reward | casino | casino | reward_form, reward_value, spins_count | "No playthrough at all." | "a reward with no wagering requirement at all" |
| 30 | featured_game | casino | casino | game_name, mechanic, boost_value, duration_days | "Game of the week or day — boosted rewards on one title. Usually a provider co-promotion." | "a game of the day or week with boosted rewards on one title" |
| 31 | prize_drops | casino | casino | drop_mechanic, prize_pool, qualifying_stake, duration_days, eligible_games | "Random or timed prizes while playing. Often a provider network campaign running across many operators at once." | "random or timed prizes dropped while playing, often a provider network campaign" |
| 32 | jackpot_promo | casino | casino | jackpot_type, seed_amount, qualifying_condition, must_drop_by | "Must-drop-by jackpots are time-bound and directly comparable." | "a jackpot promotion (must-drop-by, progressive)" |
| 33 | mystery_reward | casino | casino | mechanic, trigger, reward_range | "Wheel spins, mystery boxes, scratch cards. Reward is a range, not a value." | "a wheel, mystery box or scratch card: the reward is a range, not a value" |
| 34 | bonus_buy_offer | casino | casino | game_name, mechanic, discount_percent | "Feature-buy discounts." | "a discount on buying a slot's bonus feature" |
| 35 | high_roller_bonus | casino | casino | min_deposit, match_percent, max_bonus, dedicated_support | "Separate from a normal reload because the qualifying threshold is the point." | "a bonus for large deposits, where the qualifying threshold is the point" |
| 36 | free_play | casino | casino | play_value, time_limit, keep_winnings_cap | "House money for a fixed window." | "house money to play for a fixed time window" |
| 37 | game_show_promo | live_casino | live_casino | game_name, mechanic, prize, schedule | "Tied to live game shows — Crazy Time, Monopoly Live and similar." | "a promotion on live game shows (Crazy Time, Monopoly Live and similar)" |
| 38 | live_table_promo | live_casino | live_casino | table_type, mechanic, prize, qualifying_hand | "Lucky-card and hand-based rewards at live blackjack, roulette and baccarat tables." | "lucky-card or hand-based rewards at live blackjack, roulette or baccarat tables" |
| 39 | rakeback | poker | poker | rakeback_percent, payout_frequency, tier_dependent | "The defining poker retention mechanic." | "a share of the rake paid back to poker players" |
| 40 | freeroll | poker | poker | prize_pool, entry_condition, schedule, seats_available | "Free-entry tournament with a real prize pool." | "a free-entry poker tournament with a real prize pool" |
| 41 | bad_beat_jackpot | poker | poker | qualifying_hand, jackpot_share, current_value | "Payout for losing with a very strong hand." | "a payout for losing a poker hand with a very strong hand" |
| 42 | free_bingo_tickets | bingo | bingo | tickets_count, room, schedule, ticket_value | — | "free bingo tickets" |
| 43 | bingo_room_promo | bingo | bingo | room, mechanic, prize, schedule | "Room-specific jackpots and guaranteed games." | "a bingo room's own promotion: room jackpots, guaranteed games, free sessions" |

**Ratified component-boundary rules (G2, owner-ratified 2026-11-13, not expert-reviewed)** — [docs/component-boundaries.md](docs/component-boundaries.md)
- 1.1 "100% up to £100 plus 50 spins" = two components (welcome_bonus + free_spins); "Whether this wording is instead one deposit_match_spins component is a classification question for the corpus."
- 1.2 Daily rate = one component (`spins_per_day` + `duration_days`). 1.3 "A for X or B for Y" = one component with `levels`.
- 2.1 Same mechanic, different trigger per sport = one component per sport (daznbet early payout ×3).
- 2.2 Two rewards with own terms = two components. 2.3 "A or B" choice = `choice_group`.
- 2.4 Championship + free tickets = `tournament` + `free_bingo_tickets`.
- 2.5 "Scheduled events inside one series are not components unless each is claimable alone" (Stake poker series = one tournament).
- 2.6 "Each way to win a reward is a component. A mechanic that only earns entries for another component (missions that give draw tickets, tries that feed a draw) is a condition of that component."
- 2.7 Tiered percentages = one component with `levels`, only if the type has the field (acca_insurance has no percent field).
- 3.3 Vertical "from what the page itself shows… Knowledge about the operator does not count… No signal on the page → multi."

**Parser instructions that bear on type choice (current rules, used by the Opus run)** — [packages/parser/src/rules.ts](packages/parser/src/rules.ts)
- "A title alone is enough when it names the mechanic or the reward: 'Weekly Cashback' → cashback, '50 Free Spins' → free_spins, 'Boost Tokens' → profit_boost_token, 'Prize Drops' → prize_drops, 'Slots Tournament' → tournament…"
- "Use 'other'… only when no type's definition fits, or when nothing on the page names the mechanic: a title-only card whose title is a prize, a brand or a catchy name ('Golden Ticket', 'Star Club', 'Super League') is 'other'… Never force a mechanic into a near neighbour."
- "A title that names several mechanics ('Prize Drops & Tournaments', 'Cashback + Free Spins') gets one component per named mechanic."
- Non-promotions to leave out: "betting tools (quick bet, bet builder, edit bet, cash out, counter offers, bet sharing), live RTP or game data, how-to guides, apps and bots, affiliate programmes and jackpot game categories."
- "An amount in the headline counts as stated ('£2,000 Bingo Race' → prize_pool 2000), but an amount shared by several components goes in none of them."
- "Text fields hold the page's exact wording of the value: the whole clause that states it, not a fragment."
- The S3 recordings predate two rule changes: "component order, whole-clause text fields". — [fixtures/parser-runs/archive/sonnet-5-5-run3/README.md](fixtures/parser-runs/archive/sonnet-5-5-run3/README.md)

**Known taxonomy gaps recorded by the drafter** — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- "No field for: odds-boost percent on boosted_odds; free bet percent on acca_insurance… No type for 'first bet doubled win or lose'. No vertical for esports or skill games. Jackpot types are casino-only, so bingo and sports jackpots fall to other."

### Inferences
- **freeroll is poker-only by group and by definition** ("free-entry poker tournament"), while `tournament` (cross) "covers slot tournaments and poker events alike". A freeroll in another game (backgammon/dice) can only be typed `freeroll` with vertical `poker`; both runs did exactly that for VBET "Monthly Dice" (`{"type":"freeroll","vertical":"poker"}`), which the schema forces.
- **Casino group is locked to `casino` only — not `live_casino`, `bingo`, `sports` or `multi`.** So "INCREASING BLACKJACKPOT … TO LIVE CASINO" cannot be `jackpot_promo` with vertical live_casino; a bingo scratch card ("Everyone's A Winner") cannot be `mystery_reward` with vertical bingo; "SPORT JACKPOT" / "SPORTS JACKPOT" cannot be `jackpot_promo`. Title-only wheels typed `mystery_reward` must be `casino` (OP set `casino` for "Powerful Wheel", GT had `multi`).
- **risk_free_bet vs cashback vs money_back_special overlap.** descriptions.ts moves "first bet refunded or doubled win or lose" into `cashback` (basis stake), leaving `risk_free_bet` = "refunded if it loses". descriptions.ts also widens `money_back_special` beyond the HTML ("or the bet paid … a substitute scores, a lead lost"), which overlaps `early_payout` ("a bet paid out as won early when a stated condition is met"). descriptions.ts also widens `acca_insurance` from "one leg" (HTML) to "one leg or more".
- **tournament vs leaderboard** hinges on the word "entry": HTML says tournament "has entry", leaderboard "No entry". Whether "entry" means an entry fee or an opt-in is not defined; descriptions.ts for leaderboard says "no entry fee". A freeroll (no fee) is a tournament subtype, which contradicts "has entry" if entry = fee.
- **prize_drops vs mystery_reward vs jackpot_promo vs event_promotion**: prize_drops = random/timed prizes while playing, "often a provider network campaign"; event_promotion in casino = "a provider network event"; mystery_reward = wheel/box/scratch card with a range; jackpot_promo = must-drop-by/progressive. A network "Drops & Wins" campaign with "Random Weekly Wheel Drops" touches three of these definitions at once.
- Minor HTML/code mismatches: the HTML lists `min_deposit` as a common field; code puts it on the promotion (and on `high_roller_bonus`). no_deposit_bonus note says "hence payout_form" but the own field is `reward_form`.
- Usage in GT: 20 of 43 types appear at least once; 23 never appear (reload_bonus, missions_challenges, calendar_promo, payment_method_bonus, happy_hour, birthday_bonus, event_promotion, bet_builder_boost, live_bet_bonus, best_odds_guaranteed, free_bet_club, deposit_match_spins, wager_free_reward, featured_game, jackpot_promo, bonus_buy_offer, high_roller_bonus, free_play, game_show_promo, live_table_promo, rakeback, freeroll, bad_beat_jackpot) (computed from all 31 `expected.json`). Several of the parser's disputed answers (event_promotion, live_table_promo, freeroll, reload_bonus, missions_challenges) are types the GT never uses.

### Gaps
- No document defines what "entry" means for tournament vs leaderboard, or where a "network promotion" goes (prize_drops vs event_promotion).
- No expert review of the taxonomy or of G2 rules exists ("A gambling-promotions expert has not reviewed them yet"). — [docs/component-boundaries.md](docs/component-boundaries.md)

---

## 2. Ground-truth drafting rules that decide type, split and promotion/non-promotion

### Takeaway
The GT is AI-drafted (Claude), checked by a non-specialist owner and a second AI pass, never by a
gambling expert; its key type rules are "unclear mechanic → other", "title-only card with no stated
vertical → multi", and explicit exclusion lists for non-promotions.

### Cited Findings
- "every expected.json here was **drafted by Claude**"; owner "is not a gambling-industry specialist"; "treat field and type accuracy as **agreement with the drafter**, not as true accuracy". — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Review status: second AI pass on all 28 page fixtures (found "17 errors and 26 debatable points", all 17 errors fixed); owner check, no changes; "Reviewed by a gambling-promotions expert: none yet". — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Type rules: "When a promotion's mechanic is unclear from the text, its component is `other` with the wording." "Unclear mechanic → `other` with the wording. Title-only card with no stated vertical → `multi`." "Esports is part of the sportsbook → `sports`." — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Endpoint rule (vbet.am): "Title-only items → `other` unless the title names the mechanic." "'TV games' tournament → `multi` (TV games is not a vertical)." "'Autumn Legends' and 'Drops & Wins' titles name several mechanics → one component each; only slot tournaments get `casino`." Sub-On "kept as in S01, `multi`". — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Non-promotions: "Product features, apps, guides, charity appeals and food or drink menus do not [count]." "**Jackpot game categories** and land-based food, drink or service guarantees are not promotions. Land-based club *offers* (prizes, gifts) are counted; scope is for the owner to confirm." — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Item page vs list page: on an item page "only the main, opened promotion counts"; on a list page "every promotion card counts". — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Field rules: text fields "are exact phrases from the page"; currency only by code or unambiguous symbol ("A bare `$` is not enough"); "A value given as a range or 'from X' goes in no single-value field"; "'Up to N' money goes in the matching `max_*` field". — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Judgement calls logged per fixture, including: daznbet "1st bet doubled, win or lose" → `cashback` basis stake, "same as adjarabet Turbo Start", second part "could be `missions_challenges`"; daznbet substitute-scores → `money_back_special` "Debatable: nothing is refunded; the bet is settled as won"; vbet.com-13-5 "Backgammon, not poker. Vertical `casino`… no vertical exists for skill games"; vbet.com list: "12 cards excluded as non-promotions (RTP info, 2 guides, EventBook, Quick Bet, app, Telegram bot, Bet Builder, Edit Bet, Counter Offer, Cashout, affiliate commission)"; Mecca list "Excluded: Carers Trust, Christmas menu, Max Promise, drinks offer, and 4 jackpot game categories (Premiere Jackpots, Jackpots at Mecca, Jackpot Session, National Bingo Game)"; Big League "Missions that earn draw tickets are treated as conditions, not components." — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Debatable points the second AI pass raised but **not applied** ("for the expert reviewer"): "Assurance Buteur type; Mecca £20 bingo bonus as `max_bonus`; totogaming cashback tiers as one component; per-deposit max win; Big League missions; min odds per selection vs overall; vbet Multiple Insurance (pays when all selections lose); Monthly Dice recurrence; Kong's Barrel Blast 24-hour prize validity." Applied debatable points included "Drops & Wins split". — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Only one GT correction approved so far (C2, a boost-ladder rung); C1 withdrawn. — [fixtures/PROVENANCE.md](fixtures/PROVENANCE.md)
- Endpoint fixtures carry only titles: the vbet.am `response.json` items have only `id, title, src, href, target` keys (no description text), so every vbet.am GT `raw_text` equals the title. — [fixtures/vbet.am-2026-11-14/response.json](fixtures/vbet.am-2026-11-14/response.json)

### Inferences
- GT internal inconsistencies visible in the corpus (neutral list, for the report to weigh):
  - "Random wins" wording: «ԽԱՂԱՏՈՆ» ՊԱՏԱՀԱԿԱՆ ՇԱՀՈՒՄՆԵՐԻ ԱԿՑԻԱ ["'Khaghaton' random wins promotion"] → `prize_drops`; ՊԱՏԱՀԱԿԱՆ ՇԱՀՈւՄՆԵՐԻ ԱՆԻՎ ["random wins wheel"] parts → `other`; «ՍՓԻՆ ԳԻՖԹՍ» «ՊԱՏԱՀԱԿԱՆ ՇԱՀՈՒՄՆԵՐԻ ԱՆԻՎ» ԱԿՑԻԱ ["'Spin Gifts' 'random wins wheel' promotion"] → `free_spins` (from the words "Spin Gifts"). — [fixtures/vbet.am-2026-11-14/expected.json](fixtures/vbet.am-2026-11-14/expected.json)
  - Drops & Wins split differs by site (Mecca 2 components, vbet.com 1, vbet.am 2 with a different second type) — see section 3.
  - Tournament vertical inside "drops" campaigns: «ՆՈՆ-ՍՏՈՊ ԴՐՈՓՍ» … ԵՎ ՄՐՑԱՇԱՐԵՐ ["'Non-Stop Drops' random wins promotion and tournaments"] tournament = `casino`, but «ԴՐՈՓՍ ԸՆԴ ՈՒԻՆՍ» ԱՄԵՆՕՐՅԱ ՄՐՑԱՇԱՐԵՐ ["'Drops and Wins' daily tournaments"] tournament = `multi`, although neither title says "slot" and PROVENANCE says "only slot tournaments get `casino`". vbet.com "€25,000,000 NON-STOP DROPS | RANDOM PRIZE DROPS + TOURNAMENTS" tournament is also `casino`.
  - `prize_pool` from a headline: vbet.com "€5,000,000 GLOBAL LUCKY RUSH LEADERBOARD TOURNAMENT" → `prize_pool: 5000000`, but Mecca "Lucky Rush" ("Jump into the £5M prize pool", one leaderboard component) has no `prize_pool`. No logged reason found.
  - `payout_form: "bonus"` on vbet.com "100% CASINO WELCOME BONUS OF UP TO €250" but absent on totogaming "ԲՈՆՈՒՍ ԴԵՊՈԶԻՏԻՑ" ["Bonus from deposit"] welcome bonus and on Mecca "Welcome Offer".
  - Sub-On is kept as a promotion (`other`) on both vbet.com ("SUB-ON | NEW IN SPORTS") and vbet.am («ՍԱԲ-ՕՆ» / ՓՈԽԱՐԻՆՈւՄ | ՆՈՐ ՖՈւՆԿՑԻԱ ՎԲԵԹ-ՈւՄ ["'Sub-On' / Substitution | New feature at VBET"]) while "product features" are excluded by rule.
  - `unclassified_wording` has no rule for title vs teaser: Toto League uses the teaser, Captain Spin uses the title, JAQKpot and Double Trouble use the teaser, adjarabet Sportpot uses title+teaser glued ("Sportpot10 Million AMD Prize Pool…") on the drawer fixture but only "Sportpot" on the endpoint fixture.

### Gaps
- PROVENANCE does not explain the Mecca Lucky Rush `prize_pool` omission or the vertical difference between the two vbet.am drops-campaign tournaments.

---

## 3. Disagreements listed in the expert-review document, with page evidence and both runs

### Takeaway
Every review-doc case is reproduced below with the GT, S3 and OP answers read directly from the
recordings. Most cases are thin cards (title or one teaser line) where GT says `other` and a run
names a type; the rest are split questions (freeroll + buy-in, drops + tournament, wheel) and
promotion/non-promotion questions. In several cases S3 and OP disagree with each other.

### Cited Findings
Sources: GT from `fixtures/<id>/expected.json`; S3 from `fixtures/parser-runs/archive/sonnet-5-5-run3/<id>.json`; OP from `fixtures/parser-runs/acceptance/full/<id>.json`; case list from [docs/s03-expert-review.md](docs/s03-expert-review.md). Page wording is the GT `raw_text` (copied from `reading.md` / `response.json`). Translations in brackets are mine.

**3a. Thin cards: `other` or a specific type (review §1)**

| Fixture | Promotion | Page wording (translation) | GT | S3 | OP | What the decision hinges on |
|---|---|---|---|---|---|---|
| totogaming.am-2026-11-13 (page) | Toto Լիգա | "Toto Լիգա / Խաղա՛, կուտակի՛ր միավորներ, ստացի՛ր մրցանակներ։" ["Toto League / Play, collect points, get prizes."] | `other` (multi) | `leaderboard` (multi) | `leaderboard` (multi), scoring_mechanic = the teaser | Whether "collect points, get prizes" names a leaderboard mechanic (ranking/places are not stated; "League" is a brand-like name). `leaderboard` requires reading points-collection as ranked play; `other` requires that ranking is not stated. |
| totogaming.am-2026-11-14 (endpoint) | Toto Լիգա | same text | `other` | `leaderboard`, scoring_mechanic "կուտակի՛ր միավորներ" ["collect points"] | `other`, wording "Toto Լիգա" | Same card; OP answers differently on page vs endpoint rendering. |
| stake.com-2026-11-13 | JAQKpot! Win up to $1,000,000! | "Spin to win! JAQKpot! is a brand-new format on Stake Poker" | `other` (poker) | `other` (poker) | `tournament` (poker), max_win 1000000, format = teaser | Whether "a brand-new format on Stake Poker" + "Spin to win" names a tournament format. `tournament` requires "format" to mean a tournament format; `other` requires that no mechanic is named. |
| vbet.am-2026-11-14 (endpoint, title only) | «ՓԱՈւԵՐՖՈւԼԼ ԱՆԻՎ» | title only: ["'Powerful Wheel'"] | `other` (multi) | `other` (multi) | `mystery_reward` (casino) | Whether the word "wheel" alone names the mystery_reward mechanic (taxonomy: "Wheel spins, mystery boxes, scratch cards"). Typing it forces vertical `casino` (casino group lock) although nothing on the card says casino. |
| vbet.am-2026-11-14 (endpoint) | 20,000,000 ֏ ՖՐԻԲԵԹ \| ՊՐԵԴԻԿՏՈՐ \| ԵՎՐԱԳԱՎԱԹՆԵՐԻ ՉԵԼԵՆՋ | title only: ["20,000,000 AMD Freebet \| Predictor \| Euro Cups Challenge"] | `other` (sports) | `other` (multi) | `event_promotion` (sports), payout_form free_bet, linked_event "ԵՎՐԱԳԱՎԱԹՆԵՐԻ ՉԵԼԵՆՋ", mechanic "ՊՐԵԴԻԿՏՈՐ" | There is no "predictor game" type. `event_promotion` requires "Euro Cups" to be a named event; `other` requires that "predictor" names no type's mechanic. |
| vbet.com-2026-11-13 | INCREASING BLACKJACKPOT FROM BETCONSTRUCT TO LIVE CASINO | title only | `other` (live_casino) | `other` (live_casino) | `live_table_promo` (live_casino) | `live_table_promo` is "lucky-card or hand-based rewards at live tables"; the title names a growing jackpot. `jackpot_promo` cannot be used with live_casino (casino group lock), so the realistic choices are `live_table_promo` or `other`. |
| totogaming.am-2026-11-13 | Էքսպրես Քեշբեք \| Բոնուս | "Սպորտ / Էքսպրես Քեշբեք \| Բոնուս / Ընտրիր՝ Բոնուս, թե՞ Քեշբեք" ["Sport / Express Cashback \| Bonus / Choose: Bonus or Cashback?"] ("Express" = accumulator bet in local usage) | one `other` (sports) | `cashback` + `other` ("Բոնուս"), both choice_group A | `cashback` + `acca_boost`, both choice_group A | (1) Whether a "choose A or B" card is two components with `choice_group`. (2) Whether "Bonus" on an express (accumulator) names an acca boost — the card does not say what the bonus is; `acca_boost` requires reading it from the word "Express". |
| totogaming.am-2026-11-14 (endpoint) | Կապիտան Սփին Totogaming-ում | "Մասնակցիր Totogaming-ի «Կապիտան Սփին» պրոմո ակցիային: Գնա թաքնված գանձերի հետևից, բացահայտիր մեծ շահումներն ու փորձիր հաղթել միլիոններ" ["Take part in Totogaming's 'Captain Spin' promo campaign: go after hidden treasures, discover big wins and try to win millions"] | `other` (casino) | `event_promotion` (casino) | `other` (wording "Կապիտան Սփին") | Whether a named campaign is an "event" in the event_promotion sense (taxonomy: "a provider network event" in casino). No mechanic is stated. On the page fixture (…-13) S3 answered `other`. |
| totogaming.am-2026-11-13 and -14 | Բոնուս դեպոզիտից | "Կազինո / Բոնուս դեպոզիտից / Միացի՛ր, խաղա՛ և շահիր..." ["Casino / Bonus from deposit / Join, play and win..."] | `other` (casino) | `reload_bonus` (both fixtures) | `other` (both) | Whether "bonus from deposit" names a reload (taxonomy: "recurring deposit match for existing customers"). The item page totogaming.am-…-13-4 with the same name is a first-deposit `welcome_bonus` in GT ("…դեռ չես կատարել քո առաջին դեպոզիտը…" ["…have not yet made your first deposit…"]), so `reload_bonus` contradicts the item page. |
| vbet.am-2026-11-14 (endpoint) | MERCEDES-BENZ GLS 450, ԱՅԼ ՇԱՀՈւՄՆԵՐ + ՆՈՐՈւՅԹ ՄԵՋԻՔ ԲՈՔՍՈւՄ | title only: ["Mercedes-Benz GLS 450, other wins + new in Magic Box"] | `other` | `prize_draw` | `other` | Whether a prize list + "Magic Box" names a raffle (`prize_draw`) or a mystery box (`mystery_reward`), or neither. |

Note: the review doc says "Earlier Sonnet runs also typed these list cards" (Captain Spin → event_promotion, Bonus from deposit → reload_bonus, Magic Box car draw → prize_draw). All three are present in the S3 (run 3) recordings, on the endpoint fixtures totogaming.am-2026-11-14 and vbet.am-2026-11-14 (Bonus from deposit also on the page fixture). — [fixtures/parser-runs/archive/sonnet-5-5-run3/](fixtures/parser-runs/archive/sonnet-5-5-run3/)

**3b. Prize wheels (review §2)** — all vbet.am-2026-11-14 endpoint, title only

| Promotion | Title (translation) | GT | S3 | OP | Hinges on |
|---|---|---|---|---|---|
| «ՍՓԻՆ ԳԻՖԹՍ» «ՊԱՏԱՀԱԿԱՆ ՇԱՀՈՒՄՆԵՐԻ ԱՆԻՎ» ԱԿՑԻԱ | ["'Spin Gifts' 'Random Wins Wheel' promotion"] | `free_spins` (casino) | `other` (multi) | `mystery_reward` (casino) | Whether "Spin Gifts" (free spins as gifts) or "wheel" (mystery_reward) is the named mechanic. On vbet.com the title-only card "SPIN GIFTS" is `free_spins` in GT and OP, `other` in S3. |
| «ԱՇՆԱՆ ԼԵԳԵՆԴՆԵՐԸ» ՍԼՈԹ ՄՐՑԱՇԱՐԵՐ + ՊԱՏԱՀԱԿԱՆ ՇԱՀՈւՄՆԵՐԻ ԱՆԻՎ + ՕՐԱԿԱՆ ՇԱՀՈւՄՆԵՐԻ ԱԿՑԻԱՆԵՐ | ["'Autumn Legends' slot tournaments + random wins wheel + daily wins promotions"] | `tournament` (casino), `other` (multi), `other` (multi) | `tournament` (casino), `prize_drops` (casino) — 2 components | `tournament` (casino), `mystery_reward` (casino), `other` (casino) | Wheel = `mystery_reward` or `other`; "daily wins promotions" = `prize_drops` or `other`; whether three named mechanics are three components (S3 merged to two). |
| «ԴՐՈՓՍ ԸՆԴ ՈՒԻՆՍ» ԱՄԵՆՕՐՅԱ ՄՐՑԱՇԱՐԵՐ + «ՊԱՏԱՀԱԿԱՆ ՇԱՀՈՒՄՆԵՐԻ ԱՆԻՎ» ԱԿՑԻԱՆԵՐ ԱՄԵՆ ՇԱԲԱԹ | ["'Drops and Wins' daily tournaments + 'Random Wins Wheel' promotions every week"] | `tournament` (multi, daily), `other` (multi) | `tournament` (casino, daily), `prize_drops` (casino, weekly) | `tournament` (multi, daily), `mystery_reward` (casino, weekly) | Same wheel question; S3 reads the wheel as drops. |

**3c. "Freeroll & buy-in tournaments": one component or two (review §3)**

| Fixture | Page wording | GT | S3 | OP | Hinges on |
|---|---|---|---|---|---|
| vbet.com-2026-11-13 (list card) | "€ 30,000 \| MONTHLY DICE \| FREEROLL & BUY-IN TOURNAMENTS" | `tournament` (casino), format "FREEROLL & BUY-IN TOURNAMENTS", prize_pool 30000, recurrence monthly | `freeroll` (poker) + `tournament` (poker) | `freeroll` (poker) + `tournament` (multi) | (1) Whether one series with free and paid events is one component (G2 2.5: "Scheduled events inside one series are not components unless each is claimable alone") or two named mechanics (rules.ts: "A title that names several mechanics… gets one component per named mechanic"). (2) `freeroll` is poker-only; the game is backgammon/dice, so `freeroll` forces vertical `poker`. |
| vbet.am-2026-11-14 (endpoint) | "13,000,000 ֏ \| ԱՄՍԱԿԱՆ ԶԱՌԱԽԱՂ \| ՖՐԻՐՈԼ ԵՎ ՄՈւՏՔԱՎՃԱՐՈՎ ՄՐՑԱՇԱՐԵՐ" ["13,000,000 AMD \| Monthly Dice (backgammon) \| Freeroll and buy-in tournaments"] | `tournament` (casino), prize_pool 13000000, recurrence monthly | `freeroll` (poker) + `tournament` (poker) | `freeroll` (poker, monthly) + `tournament` (multi, monthly) | Same. |
| vbet.com-2026-11-13-5 (item page, same promotion) | "Winning chances at VBET Backgammon. Join the € 30,000 MONTHLY DICE tournaments every month. Play in the freeroll and buy-in tournaments every day…" | `tournament` (casino), format "freeroll and buy-in tournaments", is_wager_free true | one `tournament` (multi) | one `tournament` (multi), format = whole sentence | **Both runs agree with GT on the item page (one component)** but split on the list card and endpoint — the parser is inconsistent between renderings of the same promotion. Vertical: GT `casino` (drafter: "no vertical exists for skill games"), runs `multi`. |

**3d. "Drops & Wins": one component or two (review §4)**

| Fixture | Page wording | GT | S3 | OP | Hinges on |
|---|---|---|---|---|---|
| meccabingo.com-2026-11-13 | "TOURNAMENT / £25 million / to be won / Network Promotion. Opt in via games. Minimum bet varies by game. Selected games only. Maximum rewards £3K Random Weekly Wheel Drops… / Drops & Wins / Spin your favourite slots for chances to win prizes all year long!" | `prize_drops` (casino) + `tournament` (casino) | `prize_drops` only | `prize_drops` only, drop_mechanic "Maximum rewards £3K Random Weekly Wheel Drops.", prize_pool 25000000 | Whether the card heading "TOURNAMENT" names a second mechanic. OP also put the shared £25 million in prize_pool, against rules.ts "an amount shared by several components goes in none of them" (only shared if the tournament is a component). |
| vbet.com-2026-11-13 | "DROPS & WINS" (title only) | `prize_drops` (casino) | `other` (multi) | `prize_drops` (casino) | Whether "Drops & Wins" as a bare title names one mechanic (drops), two (drops + "wins" = tournaments), or none. |
| vbet.am-2026-11-14 | «ԴՐՈՓՍ ԸՆԴ ՈՒԻՆՍ» … (see 3b) | `tournament` + `other` | `tournament` + `prize_drops` | `tournament` + `mystery_reward` | Here the title names tournaments and a wheel, not drops. |

**3e. Is it a promotion at all? (review §5)**

| Fixture | Card | Page wording | GT | S3 | OP | Hinges on |
|---|---|---|---|---|---|---|
| meccabingo.com-2026-11-13 | Premiere Jackpots | "JACKPOTS / Exclusive Jackpots every day! / Games played as part of the regular bingo schedule. Diamond jackpot is reset at £10,000. Accumulated stakes determine final value." | excluded (jackpot game category) | `bingo_room_promo` | `bingo_room_promo` (daily, schedule + mechanic) | Whether a standing room jackpot is a promotion; the taxonomy's own `bingo_room_promo` note is "Room-specific jackpots and guaranteed games", which matches, while the drafting rule excludes "jackpot game categories". |
| meccabingo.com-2026-11-13 | Jackpot Session | "Big Prizes / More Jackpots? We're In! … Join us every evening after 9pm for our brand-new Jackpot Session, packed with exciting games and big-winning potential!" | excluded | `other` | `bingo_room_promo` | Same. |
| meccabingo.com-2026-11-13 | National Bingo Game | "From Thursday 12th February, the National Game jackpot is going up to an amazing £250,000! … you could win £250,000 when calling Full House in 14 numbers or less." | excluded | `bingo_room_promo` | `bingo_room_promo` | Same (a time-stated jackpot increase). |
| meccabingo.com-2026-11-13 | Mecca Max Promise | "We guarantee that all customers will be able to use an electronic Max board… If for any reason you're unable to use a Max board, we'll give you a free 24 ticket Max pack for the next time you play!" | excluded (land-based service guarantee) | `free_bingo_tickets`, tickets_count 24 | `free_bingo_tickets`, tickets_count 24 | Whether a service guarantee with a compensation reward is a promotion. |
| meccabingo.com-2026-11-13 | 2 Drinks For £7.50 | "Eyes Down, Drinks Up – Get 2 drinks for just £7.50…" | excluded (drink offer) | `other` | not listed | S3 only. |
| vbet.am-2026-11-14 | ԻՎԵՆԹԲՈւՔ \| ՊՐԵԴԻԿՏՈՐԻ ՆՈՐ ԽԱՂ VBET-ՈւՄ | ["EventBook \| New predictor game at VBET"] | excluded (EventBook, as on vbet.com) | not listed | `other` | Whether a free predictor game is a promotion. |
| vbet.com-2026-11-13 | 15% Commission for your referrals to VBET! | title only | excluded (affiliate programme) | not listed | `refer_a_friend`, referrer_reward = title | rules.ts explicitly lists "affiliate programmes" as non-promotions; OP listed it anyway. Hinges on affiliate (B2B commission) vs refer-a-friend (customer reward). |
| vbet.am-2026-11-14 | «ՍԱԲ-ՕՆ» / ՓՈԽԱՐԻՆՈւՄ \| ՆՈՐ ՖՈւՆԿՑԻԱ ՎԲԵԹ-ՈւՄ | ["'Sub-On' / Substitution \| New feature at VBET"] | kept, `other` (multi) | not listed | not listed | Opposite case: the title says "new feature"; drafting rules exclude product features. OP kept the vbet.com equivalent "SUB-ON \| NEW IN SPORTS" as `other` (sports), so OP is inconsistent across the two sites. |

### Inferences
- In the thin-card cases, GT `other` would be correct if the rule "nothing on the page names the mechanic" is applied to the card text alone; a run's type would be correct only if a single word ("wheel", "league", "format", "express", "event") is accepted as naming the mechanic, or if industry usage of a brand name is allowed (which CLAUDE.md rule 2 / rules.ts "never use your own knowledge of the operator or of gambling products" forbid).
- Two structural constraints, not page evidence, shape several run answers: the poker lock on `freeroll` and the casino lock on wheel/drop/jackpot types.

### Gaps
- Runs 1 and 2 cannot be checked per case; only totals exist: run 1 "field 74.5%, type 79.8%, invented 39", run 2 "field 80.9%, type 83.2%, invented 48", run 3 "field 81.3%, type 89.1%, invented 40", Opus "field 82.4%, type 90.8%, invented 62"; endpoint section (Opus) "field 84.1%, type 84.4%". — [PROGRESS.md](PROGRESS.md) (S03 entry)

---

## 4. Every other type / component disagreement across all 31 fixtures (both recordings)

### Takeaway
Beyond the review doc, S3 has many more type disagreements than OP (S3 differs on 21 matched
promotions + 2 missing + 5 extra; OP on 14 matched + 1 missing + 6 extra, of which 2 are order-only).
Several S3-only disagreements are in the opposite direction (GT typed, S3 `other`). OP has two
order-only differences, which the position-based scorer counts as type errors.

### Cited Findings
All rows: GT `fixtures/<id>/expected.json`; S3 `fixtures/parser-runs/archive/sonnet-5-5-run3/<id>.json`; OP `fixtures/parser-runs/acceptance/full/<id>.json`. Component lists are in recorded order.

**Order-only differences (same multiset of types, different order)**

| Fixture | Promotion | GT order | Run order | Note |
|---|---|---|---|---|
| meccabingo.com-2026-11-13-4 | Choose your ultimate welcome offer | welcome_bonus (A), free_spins (A), other ("£10 Club Voucher") | OP: welcome_bonus (A), other, free_spins (A) | Page: "unlock a £20 Bingo Bonus and a £10 Club Voucher … OR … 50 Free Spins … plus a £10 Club Voucher". The voucher is named first after the bingo bonus, so OP's order also follows a page reading. S3 matches GT order. |
| promos.www.adjarabet.am-2026-11-13-2 | Big League | leaderboard (weekly), leaderboard (monthly), prize_draw (Zeekr, 2026-12-12), prize_draw (iPhone, weekly), mystery_reward ("2 free tries every day") | OP: mystery_reward, leaderboard, leaderboard, prize_draw (weekly iPhone), prize_draw (Grand, Zeekr) | Review doc: "the parser listed Big League's daily wheel first (the page describes it last)". OP also swaps the two draws. Under positional scoring 3 of the 5 positions get the wrong type (positions 2 and 4 match by chance). |

**Type / split disagreements not in the review doc**

| Fixture | Promotion | Page wording (short) | GT | S3 | OP | Hinges on |
|---|---|---|---|---|---|---|
| promos.www.adjarabet.am-2026-11-13 | Turbo Start (item page) | "For the first eligible bet the Participant will get freebets – 100% of the bet." "…receives 100% Cashback in the form of a Freebet" | `cashback` (basis stake, 100%, max 10000, free_bet) | `risk_free_bet` (refund_type free_bet) | `cashback` (same as GT) | The page does not condition the free bet on the bet losing; `risk_free_bet` = "refunded if it loses". `risk_free_bet` would require a loss condition; `cashback` basis stake requires accepting descriptions.ts "first bet refunded or doubled win or lose is basis stake". |
| promos.www.adjarabet.am-2026-11-13-2 | Big League | Weekly/monthly missions earn draw tickets; "2 free tries every day" on the wheel | 2× leaderboard, 2× prize_draw, mystery_reward | 2× leaderboard, **2× missions_challenges** (reward "weekly draw ticket" / "main monthly draw ticket"), 2× prize_draw; **no mystery_reward** | order-only (above) | G2 2.6: "missions that give draw tickets" are conditions, not components (S3 predates the rule wording in rules.ts). S3 also dropped the daily wheel. |
| stake.com-2026-11-13 | Stake Showdown | "Get in from as little as $0.50 or buy your seat directly for $1,000" | `tournament` (multi), entry_cost 1000 | `other` | `tournament` (no entry_cost) | Whether "buy your seat" names a tournament. Note the GT sets entry_cost 1000 although the card gives "from as little as $0.50 or … $1,000" (the GT range rule says a "from X" value goes in no single-value field). |
| vbet.com-2026-11-13 | PROFIT BOOSTER (title only) | "PROFIT BOOSTER" | `profit_boost_token` (sports) | `other` | `profit_boost_token` | Whether "Profit Booster" names the token mechanic (rules.ts example: "Boost Tokens" → profit_boost_token). |
| vbet.com-2026-11-13 | DROPS & WINS / SPIN GIFTS (title only) | — | `prize_drops` / `free_spins` | `other` / `other` | `prize_drops` / `free_spins` | Title names the mechanic or not (S3 more conservative than GT here — the reverse of 3a). |
| vbet.com-2026-11-13 | €5,000,000 GLOBAL LUCKY RUSH LEADERBOARD TOURNAMENT | title only | `leaderboard` (prize_pool 5000000) | `leaderboard` + `tournament` | `leaderboard` (prize_pool 5000000) | Whether a title with both words "leaderboard" and "tournament" names two mechanics. |
| vbet.am-2026-11-14 | «ԽԱՂԱՏՈՆ» ՊԱՏԱՀԱԿԱՆ ՇԱՀՈՒՄՆԵՐԻ ԱԿՑԻԱ | ["'Khaghaton' random wins promotion"] | `prize_drops` (casino) | `other` (multi) | `prize_drops` (casino) | Whether "random wins promotion" names prize drops. |
| vbet.am-2026-11-14 | ՆՈՐ ՄԵՋԻՔ ԲՈՔՍ, ՇԱՀԵԼՈւ ՆՈՐ ՀՆԱՐԱՎՈՐՈւԹՅՈւՆՆԵՐ | ["New Magic Box, new chances to win"] | `other` | **missing** (not listed) | `other` | S3 omission. |
| vbet.am-2026-11-14 | «ՍԱԲ-ՕՆ» … ՆՈՐ ՖՈւՆԿՑԻԱ | see 3e | `other` | missing | missing | Both runs treat it as a feature. |
| meccabingo.com-2026-11-13 | Jackpot Session | see 3e | excluded | `other` (extra) | `bingo_room_promo` (extra) | Runs differ on type, agree it is a promotion. |

**Agreements on debatable GT calls (both runs match GT type)** — useful because they are not disagreements but were flagged as debatable in PROVENANCE:
- daznbet.fr-2026-11-13-2: "Peu importe le résultat (gagné ou perdu), ton 1er pari est remboursé en BonusBets* jusqu'à 50€." ["Whatever the result (won or lost), your 1st bet is refunded in BonusBets up to €50."] → GT, S3, OP all `cashback` + `cashback` (S3 and OP omit `basis` on the second component). — [fixtures/daznbet.fr-2026-11-13-2/expected.json](fixtures/daznbet.fr-2026-11-13-2/expected.json)
- daznbet.fr-2026-11-13-3 "ASSURANCE BUTEUR": "Si son remplaçant marque, ton pari sera gagnant !" ["If his substitute scores, your bet wins!"] → all three `money_back_special`.
- vbet.com-2026-11-13-3 "UP TO 100% MULTIPLE INSURANCE" → all three `acca_insurance`.
- vbet.am / vbet.com Non-Stop Drops "RANDOM PRIZE DROPS + TOURNAMENTS" → all three `prize_drops` + `tournament`.
- meccabingo.com-2026-11-13-2 "£675K Bingo Blizzard" → all three `tournament` + `free_bingo_tickets`.
- stake.com "Stake's Daily Races" ("$100,000 every 24 hours!") → all three `leaderboard`.

### Inferences
- Scorer effect: components are compared by position (`scripts/eval/score.ts`: "Components match by position inside a matched promotion"), so the two OP order-only cases cost 2 (Mecca-4, positions 2–3) and 3 (Big League) type matches plus the fields of those components, without any type disagreement. — [scripts/eval/score.ts](scripts/eval/score.ts)
- The parser is not self-consistent across renderings of the same promotion: Monthly Dice (item page 1 component, list/endpoint 2), Toto League (OP: page `leaderboard`, endpoint `other`), Sub-On (OP: kept on vbet.com, dropped on vbet.am). Any identity/stability judgement should note this.
- Direction of disagreement differs by model: OP mostly types GT-`other` cards; S3 does that too (reload_bonus, event_promotion, prize_draw, leaderboard) but also returns `other` for cards the GT types (PROFIT BOOSTER, DROPS & WINS, SPIN GIFTS, Khaghaton, Stake Showdown).

### Gaps
- S3 recordings were produced under older rules (component order, text-field length), so S3's order and text-length differences are partly rule drift, not model behaviour. — [fixtures/parser-runs/archive/sonnet-5-5-run3/README.md](fixtures/parser-runs/archive/sonnet-5-5-run3/README.md)

---

## 5. Recurring field disagreements, by field

### Takeaway
On components whose types match, the most frequent disagreements are `vertical`, `unclassified_wording`,
`recurrence` (often moved to `settlement_period` by OP on cashback), headline `prize_pool`, `payout_form`,
and text-field length (OP whole sentence vs GT one clause; S3 often shorter fragments or omission).

### Cited Findings
Counts are raw per-field differences on matched promotions (including type-mismatched components); examples are restricted to same-type components. Source of every example: GT vs `fixtures/parser-runs/archive/sonnet-5-5-run3/<id>.json` (S3) and `fixtures/parser-runs/acceptance/full/<id>.json` (OP).

**vertical** (differences: S3 28, OP 19; same-type: S3 11, OP 8)
- totogaming.am-2026-11-14 "Ողջույնի Բոնուս" ["Welcome Bonus"], card label "Կազինո" ["Casino"]: GT `casino`; S3 `sports`; OP `sports` (the same item name also exists with label "Սպորտ" ["Sport"], where all say `sports`).
- vbet.com-2026-11-13-5 Monthly Dice item page ("VBET Backgammon"): GT `casino`; S3 `multi`; OP `multi`. Same on vbet.com Non-Stop Drops tournament component: GT `casino`, both runs `multi`.
- adjarabet.am-2026-11-13 "Sportpot" (other): GT `sports`; S3 and OP `multi`. vbet.com "SPORT REEL": GT `sports`, S3 `multi`, OP `sports`. vbet.am «ԴՐՈՓՍ ԸՆԴ ՈՒԻՆՍ» daily tournaments: GT `multi`, S3 `casino`, OP `multi`. meccabingo-4 "£10 Club Voucher": GT `multi`, S3 `bingo`.
- totogaming.am-2026-11-13-4 welcome bonus: GT `casino`; S3 and OP `multi`.
- The review doc summary: "`multi` (no signal on the page) versus `casino` / `sports` read from the type or the game." — [docs/s03-expert-review.md](docs/s03-expert-review.md)

**prize_pool from a headline amount** (S3 8, OP 4)
- stake.com "Jacked Poker Series" ("$2,000,000 guaranteed across the series!") and "Stake's Daily Races" ("$100,000 every 24 hours!"): GT prize_pool 2000000 / 100000; S3 omits on both list and item fixtures; OP fills them.
- vbet.com "€5,000,000 GLOBAL LUCKY RUSH LEADERBOARD TOURNAMENT": GT 5000000; S3 omits; OP 5000000.
- meccabingo "Lucky Rush" ("£5M prize pool"): GT omits; S3 and OP 5000000. meccabingo "Drops & Wins" ("£25 million to be won", GT splits into 2 components): GT omits; OP 25000000.

**payout_form** (S3 6, OP 6)
- vbet.com "GET UP TO 100% EXTRA CASH FOR MULTIPLE BETS" (acca_boost): GT `cash`; S3 and OP omit.
- totogaming.am-2026-11-13-2 virtual-sport acca boost ("…Ստացիր շահած գումարի մինչեվ 40% չա…" ["…Get up to 40% of the winnings…"]): GT `bonus`; S3 and OP omit.
- vbet.com-2026-11-13-2 "100% CASINO WELCOME BONUS OF UP TO €250": GT `bonus`; both omit. Opposite: totogaming.am-2026-11-13-4 "ԲՈՆՈՒՍ ԴԵՊՈԶԻՏԻՑ" GT omits, OP `bonus`; Mecca "Welcome Offer" GT omits, S3 `bonus`.
- rules.ts: "payout_form, reward_form and refund_type only when the page states the form of the reward." — [packages/parser/src/rules.ts](packages/parser/src/rules.ts)

**recurrence vs settlement_period** (recurrence: S3 9, OP 12; settlement_period: S3 3, OP 4)
- vbet.com "15% DAILY CASHBACK", "10% DAILY CASHBACK ON SPORTS - UP TO €100 FREE BET", "7% WEEKLY CASHBACK LIVE CASINO & TV GAMES": GT `recurrence: daily/daily/weekly`, no settlement_period; S3 and OP put the same values in `settlement_period` and omit `recurrence`.
- totogaming.am "Սպորտ Քեշբեք" ["Sport Cashback"] and totogaming.am-13-3 "Cashback Sport": GT `recurrence: weekly`; OP omits recurrence (settlement_period weekly on the list card).
- vbet.com-2026-11-13-2 welcome bonus: GT no recurrence; OP `recurrence: one_time`.
- Hinges on which of two fields a "daily/weekly cashback" period belongs to; the taxonomy gives no usage rule separating `recurrence` (common) from `settlement_period` (cashback own field).

**Text-field length** (`trigger_condition` OP 6 / S3 2; `scoring_mechanic` OP 8 / S3 4; `format` OP 6 / S3 4; `selection` 2 / 2; `mechanic` OP 6)
- stake.com "RO-KO Special - Odds Boost" selection: GT "Kohli or Rohit"; OP "50% boosted odds on Kohli or Rohit."; S3 omits. stake.com-13-3 LoL: GT "the favourite"; S3 "favourite"; OP "The boost applies to the favourite only, as determined by Stake".
- daznbet.fr-2026-11-13-5 early_payout trigger_condition: GT "ton équipe mène de 2 buts" ["your team leads by 2 goals"]; OP "ton équipe mène de 2 buts ➡️ ton pari est gagnant !". daznbet-13-3: GT "Si son remplaçant marque, ton pari sera gagnant !"; S3 "Si son remplaçant marque"; OP adds the preceding question sentence.
- stake.com-13-5 Daily Races scoring_mechanic: GT "for every bet you place, you'll climb our Daily Race Leaderboard"; OP the whole sentence starting "Enjoy all of your Stake favourites…"; S3 omits. MAXX: GT "(x) = win ÷ bet — only your highest x counts!"; S3 "highest multiplier (x)"; OP a different sentence.
- format: Jacked Poker Series GT "tournament series"; OP "Buy in direct, or win your seat for less in a satellite…"; S3 omits. Bingo Blizzard GT "three Bingo Blizzard Sessions"; OP full sentence; S3 omits.
- Review doc: "The ground truth usually keeps one clause; Opus often returns the whole sentence. An exact-match scorer counts both shorter and longer phrases as wrong." — [docs/s03-expert-review.md](docs/s03-expert-review.md)

**unclassified_wording** (S3 22, OP 19 differences, most from type mismatches; same-type S3 5, OP 9)
- adjarabet.am-2026-11-13 "Sportpot": GT "Sportpot10 Million AMD Prize Pool Throughout the Entire Promotion Period"; OP "Sportpot"; S3 "10 Million AMD Prize Pool Throughout the Entire Promotion Period".
- totogaming.am-2026-11-13 "SPORT JACKPOT": GT "SPORT JACKPOT"; S3 and OP "Դուք կարող եք շահել 4 մակարդակի աճող Ջեքփոթներ" ["You can win 4-level growing jackpots"].
- totogaming "Կապիտան Սփին Totogaming-ում": GT full title; OP "Կապիտան Սփին". totogaming-14 "Toto Լիգա": GT the teaser; OP the title. Mecca "Everyone's A Winner": GT "Everyone's a Winner is back!"; OP "Purchase a Main Game and pick up a winning scratch card on every visit…"; S3 "pick up a winning scratch card on every visit".

**Other recurring invented fields (present in run, absent in GT, matched promotions)**
- OP: mechanic 4, settlement_period 4, expiry_days 3, scoring_mechanic 3, eligible_games 3, recurrence 3, payout_form 3, choice_group 3 (from the Express Cashback split), vertical 3 (extra components). Examples: MAXX eligible_games ["All slot games, Crash games and Galaxsys games are eligible during the promo excluding the following games"]; vbet.com-13-4 eligible_games ["TV Games and Live Casino games except for Baccarat, Dragon Tiger, Sic Bo"]; Kong's Barrel Blast expiry_days 1 (GT: "Non-cash prizes valid for 24 hours" covers only part of the rewards, so not recorded).
- S3: unclassified_wording 7, vertical 5, prize 3, recurrence 3, settlement_period 3.
- Structure: totogaming.am-2026-11-13-4 tiered welcome bonus — GT uses `deposits_covered` (100/120/150%); OP uses `levels` with `max_win` per level; S3 uses `deposits_covered` with `max_bonus` per deposit (the page states a per-deposit maximum *win* "Բոնուսից ստացվող առավելագույն շահում" ["maximum win from the bonus"], not a max bonus).

### Inferences
- Several field gaps trace to GT choices that are not written as rules (Lucky Rush prize_pool, payout_form on welcome bonuses, recurrence vs settlement_period), so a run can be "wrong" on one site and "right" on another for the same wording.
- Text-field mismatches are scored as exact string matches; any length rule change re-scores many fields at once.

### Gaps
- No written rule fixes which clause to copy into `unclassified_wording` (title vs teaser), or which of `recurrence` / `settlement_period` holds a cashback period.

---

## 6. Overall counts: `other` in the ground truth and what the parser did with it

### Takeaway
51 of 164 GT components (31%) are `other`: 28 of 119 on page fixtures, 23 of 45 on endpoint fixtures.
OP typed 8 of them (plus 1 missing promotion, 1 order artifact); S3 typed 9 (plus 2 missing promotions
and 1 missing component).

### Cited Findings
Computed from all 31 `fixtures/*/expected.json` and both recording folders.
- GT totals: 146 promotions (105 page, 41 endpoint), 164 components (119 page, 45 endpoint).
- GT type frequencies: other 51, tournament 28, cashback 11, welcome_bonus 10, leaderboard 9, early_payout 8, prize_drops 7, boosted_odds 6, acca_boost 5, free_spins 5, prize_draw 4, refer_a_friend 4, money_back_special 3, bingo_room_promo 3, acca_insurance 3, mystery_reward 2, free_bingo_tickets 1, risk_free_bet 1, no_deposit_bonus 1, profit_boost_token 1, loyalty_vip 1.
- `other` by fixture: vbet.am-2026-11-14 13 (endpoint), vbet.com-2026-11-13 10, totogaming.am-2026-11-13 8, totogaming.am-2026-11-14 6 (endpoint), adjarabet.am-2026-11-13 4, adjarabet.am-2026-11-14 4 (endpoint), meccabingo.com-2026-11-13 3, stake.com-2026-11-13 2, meccabingo.com-2026-11-13-4 1.
- **OP on the 51 GT-`other` components** (positional pairing): kept `other` 41 (one of these is the Mecca-4 voucher, which OP kept as `other` but at a different position, so the pairing shows `free_spins`); typed 8 — `mystery_reward` ×3 (Powerful Wheel; Autumn Legends wheel; Drops and Wins wheel), `leaderboard` (Toto League, page), `tournament` (JAQKpot), `cashback` + extra `acca_boost` (Express Cashback | Bonus), `event_promotion` (20,000,000 ֏ Freebet | Predictor), `live_table_promo` (Blackjackpot); missing 1 (vbet.am Sub-On).
- **S3 on the 51**: kept `other` 39; typed 9 — `reload_bonus` ×2 (Bonus from deposit, page + endpoint), `leaderboard` ×2 (Toto League, page + endpoint), `prize_drops` ×2 (Autumn Legends wheel/daily wins merged; Drops and Wins wheel), `cashback` + extra `other` (Express Cashback | Bonus), `event_promotion` (Captain Spin, endpoint), `prize_draw` (Mercedes Magic Box); missing 2 promotions (New Magic Box; Sub-On) and 1 component (Autumn Legends third part).
- Conversely, GT-typed components the runs returned as `other`: S3 6 (Stake Showdown, PROFIT BOOSTER, DROPS & WINS, SPIN GIFTS on vbet.com, «ՍՓԻՆ ԳԻՖԹՍ» on vbet.am, Khaghaton), OP 0.
- The review doc summary of the Opus confusion: "mostly `other` against a plausible specific type on thin list cards (wheel → `mystery_reward`, Blackjackpot → `live_table_promo`, Toto League → `leaderboard`)". — [PROGRESS.md](PROGRESS.md)

### Inferences
- `other` is the single largest GT class, concentrated in title-only list cards and endpoint titles (vbet, totogaming, adjarabet). The type-accuracy threshold (95%) is therefore sensitive to how thin cards are judged: OP's 8 typed `other` components plus the 2 order-only promotions account for a large share of its type misses.
- Several GT `other` components exist partly because of taxonomy locks rather than unclear wording: SPORT JACKPOT and SPORTS JACKPOT (jackpot types casino-only), Everyone's A Winner scratch cards on bingo (mystery_reward casino-only), Blackjackpot in live casino (jackpot_promo casino-only).

### Gaps
- Per-component behaviour of Sonnet runs 1 and 2 is not recoverable; the review doc's "earlier Sonnet runs" examples are all visible in run 3, so they may or may not also have occurred in runs 1–2.
