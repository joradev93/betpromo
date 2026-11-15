# Industry practice backs components, reshapes the types

Gambling professionals do not share one list of promotion types. Bonus platforms define 4 to 10 "bonus instruments". CRM and gamification vendors define "engagement mechanics" (CRM = customer relationship management software that runs player campaigns). Regulators sort offers by product, not by mechanic. Operators use brand names. Measured against that practice, **the BetPromoAI component model is right**. Real offers are built from several bonuses, each with its own terms. The UK regulator also judges the whole offer as one incentive. **The 43-type list is mostly sound as a list of mechanics, but it has two faults.** First, it mixes four different questions in one list: what the mechanic is, what the reward is, who the offer is for, and what event it is tied to. Second, it locks wheels, prize drops, jackpots and freerolls to a single vertical, while the industry runs them in every vertical. These two faults explain a large share of the disputed parser answers. We recommend 38 types instead of 43. That means keeping 27 as they are, opening 4 to every vertical, renaming or redefining 4, merging leaderboard and tournament into one, retiring 6 (most become fields), and adding 2 (bet-and-get, predictor game). On the disputed cases, the AI-drafted ground truth is right in most thin-card cases. Opus is right that a "wheel" is a mystery-reward mechanic. Both runs are right that a dated jackpot increase is a promotion. **About 4 ground-truth entries should change now, and about 20 more after the taxonomy changes** (plus a type rename across all leaderboards and tournaments if they merge). No gambling-promotion professional has confirmed any of this yet. Every judgement that needs one carries a question number (Q1–Q20), and the questions are listed at the end.

## How to read this report

**Who it is for.** The project owner reads it first. Gambling-promotion professionals read it next and confirm or correct it.

**Evidence types, from strongest to weakest:**

| Evidence | Examples | How much to trust it |
|---|---|---|
| Project files | taxonomy, schema, fixtures, parser recordings | Exact. They show what the system does, not what is correct. |
| Regulators and law firms | UKGC, ASA, Spelinspektionen, Irwin Mitchell | Strong for legal categories. Regulators define no list of bonus types. |
| Platform and CRM vendor docs | SOFTSWISS, Altenar, Fast Track, Optimove, Smartico | Strong for how the industry names things. Most full type lists are behind logins. |
| Trade press | iGaming Business, European Gaming, PokerNews, Pokerfuse, Gambling Insider | Good. Often based on press releases. |
| Affiliate sites | OLBG, Goal.com, Action Network, Casinos.com | Weakest. Useful for consumer vocabulary. Some findings came from search snippets only. |

**Labels used in the tables.**

| Label | Meaning |
|---|---|
| GT | Ground truth: `fixtures/<id>/expected.json`. Drafted by Claude, checked by the owner and a second AI pass. **No gambling expert has reviewed it** ([PROVENANCE](../fixtures/PROVENANCE.md)). |
| S3 | Sonnet 5.5 corpus run 3 (`fixtures/parser-runs/archive/sonnet-5-5-run3/`). It ran under older rules for component order and text-field length. |
| OP | Opus 5.5 run (`fixtures/parser-runs/acceptance/full/`). |
| Runs 1–2 | Earlier Sonnet runs. Only their totals survive (type accuracy 79.8% and 83.2%), so we cannot check them case by case ([PROGRESS.md](../PROGRESS.md)). |
| Check: Qn | This judgement needs a professional's confirmation. Qn is the question number at the end. |
| Confidence | High / Medium / Low: our confidence in a verdict before expert review. |

**Key terms** (for readers who are not gambling specialists):

| Term | Meaning |
|---|---|
| Accumulator ("acca"); "express" in CIS usage; "parlay" in the US | One bet that combines several selections ("legs"). All legs must win. |
| Free bet / bonus bet / bet credit | A stake paid by the operator. Usually only the profit is paid out, not the stake. |
| Wagering requirement | How many times a bonus must be bet before it can be withdrawn. |
| Rake / rakeback | The fee a poker room takes from each pot / a share of that fee paid back to the player. |
| Freeroll; buy-in | A tournament with free entry; the entry fee for a tournament. |
| Network promotion | A campaign paid for by a game provider and run on many operator sites at once, for example Pragmatic Play "Drops & Wins". |
| Prize drop | A random prize given to a player on a qualifying spin or bet. No ranking. |
| Leaderboard / race | Players are ranked by a score over a period. The top places win prizes. |

**One rule frames every verdict.** Industry usage tells us what each type *means*. The page text still decides which type a card gets. The project forbids using outside knowledge about an operator or a product to fill gaps ([CLAUDE.md](../CLAUDE.md), rule 2; [rules.ts](../packages/parser/src/rules.ts)). So when a card only shows a brand name, "the industry would guess X" is not enough to type it.

## Professionals classify promotions on four separate axes, not one list

No public standard exists. The only clear public type list from a platform is the **SOFTSWISS sportsbook list**: Wager Bonus, Express Bet of the Day, Comboboost, Freebet (sub-types No Risk / AllWin / OnlyWin), Bet Insurance and Cashback, plus "exclusive" Hunting Bonus, Lootbox and Freebet Booster ([SOFTSWISS](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)). Altenar names four sportsbook types: Deposit Bonus, Risk-Free Bets, Multiple Bonus and Cashback ([Altenar](https://altenar.com/blog/sportsbook-features-guide-bonus-engine/)). Atlaslive publishes two lists of 8, one for casino and one for sportsbook ([Atlaslive](https://atlaslive.tech/content-hub/types-of-bonuses-in-online-casino-and-sports-betting-platforms-compliance-landscape)). BetConstruct, EveryMatrix, Kambi and others publish no type list; their lists sit inside operator back offices ([BetConstruct Spring BME](https://www.betconstruct.com/spring-bme)). No paid analyst taxonomy (H2, Eilers & Krejcik) was found in public sources. So **there is no published competitor taxonomy to align with**.

The sources do agree on *how* to classify. When their lists are compared, four axes appear again and again:

| Axis | What it answers | Who uses it | Examples |
|---|---|---|---|
| **Mechanic** | How is the value earned? | Operators, affiliates, academics | odds boost, acca insurance, prize drop, tournament, wheel |
| **Reward form (instrument)** | What does the player get? | Bonus engines | bonus money with wagering, free bet, free spins, cash, points, tickets |
| **Trigger / audience** | Who gets it, and when? | Bonus engines, CRM | sign-up, Nth deposit, birthday, loss, VIP level |
| **Product** | Which gambling product? | Regulators | UKGC: betting, bingo, casino, lotteries |

The evidence for keeping these axes apart is direct. SOFTSWISS cashback is "paid as a freebet or wager bonus", so the mechanic (loss refund) and the reward form are separate ([SOFTSWISS](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)). Fast Track credits tournament prizes "as Bonuses", so the tournament is the mechanic and the bonus is the reward ([Fast Track](https://www.fasttrack.ai/en/resources/knowledge-base/rewards/tournaments)). Gamanza's reward types (Tokens, XP Points, Boosters, Bonus Offers, Cash Rewards, Minigames) pass bonuses through from "your external Bonus Engine" ([Gamanza](https://resources.gamanzaengage.com/gamification/reward-types)). SOFTSWISS treats freebet settlement variants as **sub-types of one type**, not as separate types.

**Each vertical has its own vocabulary.** The table below summarises how professionals in each area talk.

| Vertical | How professionals name and group promotions | Key evidence |
|---|---|---|
| Sportsbook | Brand names dominate (bet365 "Bet Boost", Paddy Power "2-Up" and "Super Sub", FanDuel "No Sweat"). The same label can mean opposite things: Altenar's "risk-free bet" is a stake paid by the operator, while US and UK consumer usage means a first-bet refund. So classification must follow the mechanic, not the label. | [Altenar](https://altenar.com/en-us/blog/sportsbook-features-guide-bonus-engine); [Action Network](https://www.actionnetwork.com/education/what-does-each-sportsbook-bonus-mean); [Gambling Insider](https://www.gamblinginsider.com/magazine/854/paddy-powers-super-sub-changing-the-game) |
| Casino | Two layers: bonus *instruments* (deposit match, free spins, cashback, no-deposit) and *engagement mechanics* (tournaments, drops, wheels, missions). Provider-funded network campaigns are a large, separate category. | [CasinoBeats/SOFTSWISS](https://casinobeats.com/2021/07/30/softswiss-how-bonuses-are-keeping-players-in-the-game/); [Racing Post](https://www.racingpost.com/online-casino/articles/drops-and-wins-slots) |
| Live casino | Mostly the generic mechanics (cashback, tournaments, drops) limited to live games. "Lucky numbers" and multipliers are usually game features, not promotions. | [Gambling Insider](https://www.gamblinginsider.com/press/11691/pragmatic-play-levels-up-drops-wins-with-game-changing-1000000-monthly-prize-pool); [European Gaming](https://europeangaming.eu/portal/latest-news/2023/12/06/148868/pragmatic-play-multiplies-the-excitement-with-lucky-6-roulette/) |
| Poker | A stable set: rakeback, freerolls, leaderboards (also called "rake races"), bad beat jackpots, splash pots / cash drops, high-hand bonuses. Professionals separate these from game formats such as Spin & Go multipliers and satellites. | [PokerNews](https://www.pokernews.com/strategy/casino-poker-for-beginners-high-hand-bonus-bad-beat-jackpot-21976.htm); [Pokerfuse](https://pokerfuse.com/news/poker-room-news/212073-how-ggpoker-will-give-away-7500000-prizes-month-your/) |
| Bingo | Three layers: free play (tickets, free rooms), room events (1p tickets, buy-one-get-one-free, guaranteed games, jackpot nights) and online-to-club offers (club vouchers). | [OLBG](https://www.olbg.com/news/bingo-promotions-week-1p-tickets-bogof-sales-and-1000-jackpots-across-top-sites) |
| Cross-vertical engagement | CRM vendors define missions, tournaments, wheels, scratch mini-games, levels and points shops. UK law separates a lottery (paid, chance), a free draw (no payment) and a prize competition (skill). Refer-a-friend (a player reward) is clearly separate from an affiliate programme (a B2B marketing channel). | [Optimove](https://www.optimove.com/resources/learning-center/gamification-in-igaming); [Irwin Mitchell](https://prodvercel.irwinmitchell.com/business/licensing/betting-gaming/prize-draws); [Track360](https://www.track360.io/learn/refer-a-friend-program-design/referral-vs-affiliate-programs) |

**The academic frame codes one type per offer.** Hing et al. (2015) coded 223 Australian betting inducements into about 15 generic types. The largest were refund/stake-back offers (27%), sign-up offers (13%), better odds (13%) and better winnings (12%). The list also includes "winnings paid even if you don't win" (early payout), happy hour, refer a friend, and free bets for predicting a match outcome ([Hing et al. 2015](https://silo.tips/download/review-and-analysis-of-sports-and-race-betting-inducements)). It has no component model, and it covers sports and racing only.

## The component model matches how offers are built and regulated

**Offers are separate bonuses under one headline.** Flush gives each of the first three deposits its own match percentage, maximum and opt-in ([Flush](https://intercom.help/flush/en/articles/8291022-flush-welcome-bonus)). Marathonbet's casino package reportedly applies 35x wagering to the bonus and 30x to spin winnings ([affiliate guide](https://intercom.help/promocodebonus/en/articles/16207572-marathonbet-bonus-code-welcome100-casino-package-terms-2026)). Wildz sells "100% match up to 100 + 5 free bets" as one offer with two instruments ([Wildz](https://intercom.help/wildz-help-center/en/articles/11892433-sports-welcome-bonus-100-match-up-to-100-5-free-bets)). This is exactly "one promotion, many components, each with its own type and terms".

**The regulator judges the whole offer.** From 19 January 2026, UKGC bans "the mixing of product types (for example, betting, bingo, casino and lotteries) within incentives". It also caps wagering at 10 times ([UKGC](https://www.gamblingcommission.gov.uk/consultation-response/autumn-2023-consultation-proposed-changes-to-lccp-and-rts-socially/executive-summary-socially-responsible-incentives-consultation-response)). A per-component vertical makes the mixed-product check simple: do the component verticals fall into more than one UKGC product type? The UKGC text does not say whether the 10x cap applies per component or per offer. That stays an open question for the project.

**Offers with a choice are real.** US offers such as "Bet $25, Get $50 in Bonus Bets or 200% Profit Boost" are one offer with alternative rewards ([Yahoo Sports](https://sports.yahoo.com/betting/promos/article/betparx-promo-code-yahoobonus-bet-25-get-50-in-bonus-bets-or-200-profit-boost-for-fridays-nba-cup-195500645.html)). This supports the project's `choice_group` field.

**Verdict: keep the component model.** Confidence: High. One gap remains. The UKGC product types do not map one-to-one to the project's verticals: live casino maps to casino, and poker's place is not stated (already an open question in [CLAUDE.md](../CLAUDE.md)).

## The 43 types mix four questions, and the vertical locks force wrong answers

### Some types are not mechanics

Most of the 43 types are mechanics. Several answer one of the other three questions. When one list mixes axes, one promotion can fit two types. The parser then disagrees with the ground truth even when both readings are reasonable.

| Type | Which question it really answers | Evidence | Problem it causes |
|---|---|---|---|
| `wager_free_reward` | Reward attribute (wagering = 0) | "Wager-free" appears on drops, VIP bonuses and spins ([Racing Post](https://www.racingpost.com/online-casino/articles/drops-and-wins-slots); [TheSpike.gg](https://www.thespike.gg/reviews/stake-com/vip-bonus)). The common field `is_wager_free` already exists ([fields.ts](../packages/domain/src/fields.ts)). | Wager-free spins fit both `free_spins` and `wager_free_reward`. |
| `deposit_match_spins` | A bundle of two components | Spins carry their own wagering ([affiliate guide](https://intercom.help/promocodebonus/en/articles/16207572-marathonbet-bonus-code-welcome100-casino-package-terms-2026)). The project's own rule G2 1.1 already splits "100% up to £100 plus 50 spins" into two components ([component-boundaries.md](../docs/component-boundaries.md)). | Breaks rule 4 ("a single-mechanic promotion is one component"). Never used in the GT. |
| `event_promotion` | Theme | Event offers are built from other mechanics: free bets, draws, calendars ([Gambling Insider](https://www.gamblinginsider.com/news/27813/mecca-bingo-offering-free-christmas-bingo-to-gavins-and-staceys)). | A World Cup free bet fits both `event_promotion` and its real mechanic. Both runs used it on cards that state no mechanic. |
| `happy_hour` | Time window on another mechanic | GGPoker "Happy Hours" double leaderboard points; they modify another promotion ([Pokerfuse](https://pokerfuse.com/news/poker-room-news/212073-how-ggpoker-will-give-away-7500000-prizes-month-your/)). Hing et al. do list "happy hour" as a sports type (4%). | Odds boosted for one hour fits both `boosted_odds` and `happy_hour`. |
| `welcome_bonus` / `reload_bonus` / `high_roller_bonus` | Audience or threshold on one instrument (deposit match) | SOFTSWISS issues bonuses "on a player's Nth deposit" ([CasinoBeats](https://casinobeats.com/2021/07/30/softswiss-how-bonuses-are-keeping-players-in-the-game/)). At Stake, "reload" means a VIP bonus paid out over time, not a deposit match ([TheSpike.gg](https://www.thespike.gg/reviews/stake-com/vip-bonus)). | "Bonus from deposit" with no audience stated fits no type (see the disputed cases). Check: Q16. |
| `freeroll` | Entry attribute (free) on a tournament | "Freeroll" = a free-entry tournament ([CardPlayer](https://www.cardplayer.com/poker-freerolls)). Free-play slot tournaments exist ([Casinos.com](https://www.casinos.com/guides/slots-tournaments-vs-drops-wins-which-are-easier-to-win)). | "Freeroll & buy-in tournaments" becomes two components, and the poker lock follows. Check: Q2. |

### The vertical locks contradict industry practice

The schema allows every vertical only for the 15 cross-vertical types. Casino types may use `casino` only. Poker types may use `poker` only ([schema.ts](../packages/domain/src/schema.ts)). The industry runs these mechanics everywhere:

| Locked type | Industry use outside its vertical | Corpus cards it pushes to `other` or to a wrong vertical |
|---|---|---|
| `prize_drops` (casino) | Pragmatic live Drops & Wins on roulette, blackjack and baccarat ([Gambling Insider](https://www.gamblinginsider.com/press/11691/pragmatic-play-levels-up-drops-wins-with-game-changing-1000000-monthly-prize-pool)); poker cash drops ([DeucesCracked](https://www.deucescracked.com/poker/coinpoker-promotions)) | — |
| `jackpot_promo` (casino) | Bingo jackpot nights ([OLBG](https://www.olbg.com/news/buzz-bingos-huge-215000-jackpot-night-confirmed-january-31st)) | "Increasing Blackjackpot … to Live Casino"; the SPORT JACKPOT / SPORTS JACKPOT cards |
| `mystery_reward` (casino) | Smartico's wheel and scratch mini-games are loyalty tools for any product ([European Gaming](https://europeangaming.eu/portal/latest-news/2022/03/07/110460/smartico-is-introducing-new-additions-to-its-gamification-solutions/)); daily login wheels ([next.io](https://next.io/win/us/sweepstakes-casinos-with-the-best-daily-wheel-bonuses/)) | "Powerful Wheel" and the other vbet.am wheels (typing them forces `casino`); Mecca "Everyone's A Winner" scratch card (bingo) |
| `freeroll` (poker) | Free-entry tournaments in other games | VBET "Monthly Dice" (backgammon) typed `freeroll` + `poker` by both runs, because the schema forces it |
| `rakeback` (poker) | Stake casino rakeback: "5% of the edge back on every casino bet" ([Stake help centre](https://intercom.help/stake-casino/en/articles/4793501-stake-vip-program-overview)) | — |

**Verdict: open `prize_drops`, `jackpot_promo`, `mystery_reward` and `rakeback` to every vertical.** Confidence: High for the industry fact, Medium for the design choice. Check: Q3. At least 7 of the GT's 51 `other` components exist partly because of these locks, not because the wording is unclear: three wheels, two sports jackpots, one live jackpot and one bingo scratch card. The drafter saw this too: "Jackpot types are casino-only, so bingo and sports jackpots fall to other" ([PROVENANCE](../fixtures/PROVENANCE.md)).

### Missing types and missing fields

The industry names three mechanics that have no clean home today.

| Missing mechanic | Industry evidence | Corpus cards affected | Proposal |
|---|---|---|---|
| **Bet-and-get**: a qualifying bet earns a reward whatever the result ("Bet £10 get £30", "first bet refunded win or lose") | ASA rules on qualifying bets ([ASA](https://www.asa.org.uk/advice-online/gambling-betting-and-gaming-free-bets-and-bonuses.html)); "Bet $5, win $200" paid as bonus bets ([Action Network](https://www.actionnetwork.com/education/what-does-each-sportsbook-bonus-mean)). The drafter already noted: "No type for 'first bet doubled win or lose'" ([PROVENANCE](../fixtures/PROVENANCE.md)). | adjarabet Turbo Start; daznbet "1er pari remboursé… gagné ou perdu" (both GT `cashback` basis stake) | New type `bet_and_get`. Check: Q6. |
| **Free-to-play predictor** | Sky Bet "Super 6" and bet365 "6 Scores Challenge" ([Goal.com](https://www.goal.com/en-gb/betting/sky-super-6/blt76b59ae3dc196324)); Optimove "prediction games" ([Optimove](https://www.optimove.com/solutions/igaming/gamification)); Hing et al. "predict the outcome of a match". UK law treats skill-based entry as a prize competition, not a draw ([Irwin Mitchell](https://prodvercel.irwinmitchell.com/business/licensing/betting-gaming/prize-draws)). | vbet.am "20,000,000 ֏ Freebet \| Predictor \| Euro Cups Challenge"; EventBook | New cross-vertical type `predictor_game`. Check: Q5. |
| **Settlement special without a refund**: the bet is paid as a winner on a stated in-match event (Super Sub, Sub-On, "if his substitute scores, your bet wins") | Paddy Power "Super Sub": the bet moves to the substitute player ([Gambling Insider](https://www.gamblinginsider.com/magazine/854/paddy-powers-super-sub-changing-the-game)) | vbet.com / vbet.am Sub-On (GT `other`); daznbet "Assurance Buteur" (GT `money_back_special`, marked "debatable: nothing is refunded") | Widen and rename `money_back_special` (see the type table). Check: Q8. |

Professionals also use several attributes the schema lacks. These are fields, not types: **funding source** (operator vs provider network; a new Drops & Wins season is not a competitor's own initiative, which matters for overnight alerts) ([Racing Post](https://www.racingpost.com/online-casino/articles/drops-and-wins-slots)); **reward forms** such as tournament tickets, loyalty points and restricted currency (GGPoker "Cash Game Dollars") ([Pokerfuse](https://pokerfuse.com/news/poker-room-news/212073-how-ggpoker-will-give-away-7500000-prizes-month-your/)); **stake returned yes/no** on free bets ([Action Network](https://www.actionnetwork.com/education/what-does-each-sportsbook-bonus-mean)); **time window**; **free entry**; and **redemption channel** (online vs club, for Mecca and Buzz club vouchers) ([OLBG](https://www.olbg.com/news/buzz-bingo-launch-215000-one-night-jackpot-event)). Loss linkage and recurrence matter for compliance. Sweden allows a bonus only the first time a player plays ([Spelinspektionen ruling](https://www2.spelinspektionen.se/globalassets/dokument/ovriga-dokument/domar/linkoping-fr-11116-20-dom-2021-09-21.pdf)), and the Netherlands bans "any bonus that is in any way linked to a loss" ([SBC News](https://sbcnews.co.uk/europe/2024/02/02/ksa-doubles-down-on-loss-based-cashback-bonus-restrictions/)).

## Type-by-type verdict: keep 27, open 4, rename 4, merge 2, retire 6, add 2

"Unverified" means this research found no industry source for the type either way. It is not evidence against the type.

### Cross-vertical (15)

| # | Type | Industry names | Verdict | Reason | Check |
|---|---|---|---|---|---|
| 1 | welcome_bonus | sign-up bonus, deposit match, first deposit bonus | Keep. Define strictly as "deposit match for new customers". | Matches SOFTSWISS "Sign-Up Bonus" and Altenar "Deposit Bonus". Bet-and-get welcome offers go to the new type. | Q16 |
| 2 | no_deposit_bonus | no-deposit bonus, sign-up bonus | Keep | Named by SOFTSWISS and Atlaslive. | — |
| 3 | reload_bonus | reload, recurring deposit bonus | Keep | Its meaning varies by segment (Stake: VIP payout over time). | Q16 |
| 4 | cashback | cashback, lossback, casino insurance | Keep. **Narrow it** to a share of losses or stakes over a period. | SOFTSWISS and Altenar define it as a refund of losses. "First bet refunded win or lose" is not cashback in vendor usage; move it to `bet_and_get`. | Q6 |
| 5 | refer_a_friend | refer-a-friend, tell a friend, referral | Keep. Affiliate programmes stay out of scope. | Track360 separates player referral from B2B affiliates. Crypto "player commission" schemes are a hybrid. | Q11 |
| 6 | loyalty_vip | VIP, rewards, comp points, level-up bonus, points shop | Keep | Covers levels, shops and weekly boosts ([Smartico](https://europeangaming.eu/portal/latest-news/2022/03/07/110460/smartico-is-introducing-new-additions-to-its-gamification-solutions/)). | — |
| 7 | leaderboard | leaderboard, race, rake race, wager race | **Merge with `tournament`** | Fast Track and Optimove treat the leaderboard as the ranking *display* of a tournament. "Race" is a synonym. The current split depends on the word "entry", which no document defines. Smartico lists them separately. | Q1 |
| 8 | tournament | slot tournament, poker tournament, series | **Merge** (as above), with `scoring_mechanic`, `entry_cost` and a new free-entry field | See row 7. | Q1 |
| 9 | prize_draw | prize draw, raffle, free draw | Keep. Define as "random pick from a pool of entrants at a set time". | UK legal sense ([Irwin Mitchell](https://prodvercel.irwinmitchell.com/business/licensing/betting-gaming/prize-draws)). Wheels and predictors are excluded. | — |
| 10 | missions_challenges | missions, quests, challenges, achievements | Keep | Matches Optimove, Smartico and the GGPoker "Honeymoon" missions. | — |
| 11 | calendar_promo | advent calendar, daily calendar | Keep | Optimove "sports and seasonal calendars". | — |
| 12 | payment_method_bonus | crypto / e-wallet bonus | Keep (unverified) | Not researched. | Q19 |
| 13 | happy_hour | happy hour, power hour | **Turn into a `time_window` field** | It modifies another mechanic (GGPoker). | Q17 |
| 14 | birthday_bonus | birthday bonus | Keep | Named by SOFTSWISS. | — |
| 15 | event_promotion | event bonus, seasonal promo | **Turn into a `linked_event` theme field** | A theme, not a mechanic. SOFTSWISS puts "Events bonuses" under Wager Bonus. Never used in the GT. | Q17 |

### Sportsbook (11)

| # | Type | Industry names | Verdict | Reason | Check |
|---|---|---|---|---|---|
| 16 | boosted_odds | odds boost, price boost, supercharge, power price, super boost | Keep | Operator-set price on a named selection ([Newsday/bet365](https://www.newsday.co.zw/news/article/200051129/bet365-promotions-explained-acca-boost-early-payout-everything-you-need-to-know)). | — |
| 17 | acca_boost | acca boost, Comboboost, Multiple Bonus, parlay boost, express bonus | Keep | SOFTSWISS, Altenar. Fold in "Express Bet of the Day" (a pre-built multi with a bonus). | — |
| 18 | acca_insurance | acca insurance, parlay insurance, Acca Edge | Keep. Also covers bet builder insurance (scope field). | Pays when one leg loses ([TNT Sports](https://www.tntsports.co.uk/betting/guide/acca-insurance/)). | — |
| 19 | risk_free_bet | no sweat, first bet insurance, second chance, first bet on the house | **Rename** to `first_bet_refund` | "Risk-free" is banned or discouraged wording in UK ads ([ASA](https://www.asa.org.uk/advice-online/gambling-betting-and-gaming-free-bets-and-bonuses.html)) and was dropped by the US AGA code ([CDC Gaming](https://cdcgaming.com/aga-bans-risk-free-wording-from-sportsbook-ads/)). Altenar uses the same label for the opposite mechanic. | Q7 |
| 20 | money_back_special | bore draw refund, sub insurance, Super Sub, Sub-On | **Rename and widen** to `insurance_special`: refund *or* win settlement on a stated in-match event, except a lead (that is `early_payout`) | [bettingexpert](https://www.bettingexpert.com/bookmakers/bore-draw); [Gambling Insider](https://www.gamblinginsider.com/magazine/854/paddy-powers-super-sub-changing-the-game). The parser description already widened it ([descriptions.ts](../packages/parser/src/descriptions.ts)). | Q8 |
| 21 | early_payout | Early Payout, 2-Up | Keep | bet365, Paddy Power. | — |
| 22 | bet_builder_boost | bet builder boost, SGP boost | Keep | Bet-builder *insurance* goes to `acca_insurance`. | — |
| 23 | live_bet_bonus | — | Keep (unverified) | No industry name found. It may overlap `insurance_special`. | Q19 |
| 24 | best_odds_guaranteed | BOG | Keep | Standard in UK racing. | — |
| 25 | free_bet_club | free bet club, Sky Bet Club | Keep | Goal.com runs a "best free bet clubs" page. | — |
| 26 | profit_boost_token | profit boost (token) | Keep | Held by the customer, applied to a bet they choose ([Caesars](https://www.caesars.com/sportsbook-and-casino/ma/betting/profit-boost/)). | — |
| new | **bet_and_get** | bet X get Y, first bet matched | **Add** | See the missing-types table. | Q6 |
| new | **predictor_game** (cross-vertical) | Super 6, predictor, score challenge | **Add** | See the missing-types table. | Q5 |

### Casino and live casino (12)

| # | Type | Industry names | Verdict | Reason | Check |
|---|---|---|---|---|---|
| 27 | free_spins | free spins, bonus spins, extra spins | Keep | The most common casino reward. | — |
| 28 | deposit_match_spins | "100% + 200 FS" | **Retire** (two components) | See the axis table. | Q17 |
| 29 | wager_free_reward | wager-free, no wagering, cash spins | **Retire** (use the `is_wager_free` field) | See the axis table. | Q17 |
| 30 | featured_game | game of the week | Keep | — | — |
| 31 | prize_drops | prize drops, cash drops, random drops | Keep, **open to all verticals** | Pragmatic live drops; poker cash drops. | Q3 |
| 32 | jackpot_promo | must-drop jackpot, daily jackpot, mystery jackpot | Keep, **open to all verticals**. A promotion only when time-bound or with added value. | Many jackpots are game features ([European Gaming/Red Tiger](https://europeangaming.eu/portal/press-releases/2019/10/01/55369/red-tiger-launches-hourly-jackpots/)). "Mystery jackpot" belongs here, not in `mystery_reward` ([EGT catalogue](https://www.egt-bg.ro/images/egt-catalogue-2022.pdf)). | Q3, Q9 |
| 33 | mystery_reward | spin the wheel, loyalty wheel, mystery box, scratch mini-game, Bonus Crab, lootbox | Keep, **open to all verticals** | One player triggers a random prize for themselves. It is not a draw ([CasinoBeats](https://casinobeats.com/2022/02/01/yuval-mechoullam-gamification-quite-literally-a-game-changer/)). | Q3 |
| 34 | bonus_buy_offer | feature-buy discount | Keep (not researched) | — | — |
| 35 | high_roller_bonus | high roller bonus | Keep (unverified) | Could become a threshold on a deposit match. | Q16 |
| 36 | free_play | free play | Keep (unverified) | Pennsylvania asked operators to drop the wording "free play" ([SBC Americas](https://sbcamericas.com/2023/03/15/pgcb-free-bets-pa-sports-betting-marketing/)). | Q19 |
| 37 | game_show_promo | — | **Retire**: use the generic types with vertical `live_casino` | Live promotions are mostly generic mechanics on live games ([Action Network](https://www.actionnetwork.com/news/get-10-casino-cashback-on-live-dealer-games-at-bet365-casino-in-october)). | Q20 |
| 38 | live_table_promo | lucky cards, blackjack hand bonus | **Narrow** to `live_hand_bonus`: pays on a stated hand or outcome | theScore "Lucky New Year Cards" ([theScore help](https://thescorebethelp.zendesk.com/hc/en-us/articles/33156257163277-Lucky-New-Year-Cards)). Live cashback and live leaderboards use the generic types. | Q20 |

### Poker and bingo (5)

| # | Type | Industry names | Verdict | Reason | Check |
|---|---|---|---|---|---|
| 39 | rakeback | rakeback, rewards programme | Keep, **open to all verticals** | Casino rakeback at Stake. | Q3 |
| 40 | freeroll | freeroll | **Retire into `tournament`** with a free-entry field | See the axis table. | Q2 |
| 41 | bad_beat_jackpot | bad beat jackpot | **Widen** to `poker_hand_jackpot`: bad beat, high hand, aces cracked, table-wide | PokerNews lists these as one family ([PokerNews](https://www.pokernews.com/strategy/casino-poker-for-beginners-high-hand-bonus-bad-beat-jackpot-21976.htm)). Splash pots and cash drops go to `prize_drops` (poker). | Q19 |
| 42 | free_bingo_tickets | free tickets, free room | Keep. A free room counts here. | The reward is free play ([OLBG](https://www.olbg.com/news/bingo-britain-launches-50-free-tickets-offer-30-days-free-bingo)). | — |
| 43 | bingo_room_promo | 1p tickets, buy-one-get-one-free, guaranteed game, jackpot night | Keep. Define: the operator changes a room's or game's terms. A standing progressive jackpot is not a promotion. | [OLBG](https://www.olbg.com/news/bingo-promotions-week-1p-tickets-bogof-sales-and-1000-jackpots-across-top-sites) | Q9 |

**Vertical list.** Backgammon and dice have no vertical. The drafter noted "no vertical exists for skill games" ([PROVENANCE](../fixtures/PROVENANCE.md)). `multi` means "applies to more than one product and does not say which". Backgammon is one product, and the page names it, so `multi` is also wrong. Check: Q18.

## Disputed cases: the ground truth mostly holds, with clear exceptions

Page wording comes from the GT `raw_text`. Translations from Armenian are in square brackets. The case list comes from [s03-expert-review.md](../docs/s03-expert-review.md) plus all other disagreements across the 31 fixtures.

### Thin cards: `other` or a named type

The project rule decides most of these. A type needs page words that name the mechanic. Industry usage tells us *whether a given word really names one*.

| Card (fixture) | Page says | GT | S3 | OP | Who is right | Confidence | Check |
|---|---|---|---|---|---|---|---|
| Toto Լիգա (totogaming page + endpoint) | "Play, collect points, get prizes." | `other` | `leaderboard` | page `leaderboard`, endpoint `other` | **GT.** "Collect points, get prizes" also describes a loyalty points shop ([Smartico](https://europeangaming.eu/portal/latest-news/2022/03/07/110460/smartico-is-introducing-new-additions-to-its-gamification-solutions/)). No ranking is stated. No source defines "league" as a promotion term. | Medium | Q13 |
| JAQKpot! (stake.com) | "Spin to win! … a brand-new format on Stake Poker", win up to $1,000,000 | `other` (poker) | `other` | `tournament` | **GT / S3.** "Spin to win" plus a giant top prize matches random-multiplier formats like Spin & Go, which professionals treat as a *game format*, not a promotion ([PokerNews](https://www.pokernews.com/strategy/spin-and-go-poker-36231.htm)). It may not be a promotion at all. | Medium | Q14 |
| «Powerful Wheel» (vbet.am, title only) | title only | `other` (multi) | `other` | `mystery_reward` (casino) | **OP on the type, nobody on the vertical.** "Wheel" names the mechanic in industry usage. The casino lock forced `casino`, though nothing on the card says casino. After opening the lock: `mystery_reward`, `multi`. | Medium | Q3, Q4 |
| 20,000,000 ֏ Freebet \| Predictor \| Euro Cups Challenge (vbet.am) | title only | `other` (sports) | `other` (multi) | `event_promotion` | **GT for now.** "Predictor" names a real mechanic that has no type. `event_promotion` is a theme. After adding `predictor_game`: `predictor_game` (sports), `prize_pool` 20,000,000, `payout_form` free_bet. | Medium | Q5 |
| Increasing Blackjackpot from BetConstruct to Live Casino (vbet.com) | title only | `other` (live_casino) | `other` | `live_table_promo` | **GT.** The title names a growing jackpot, not a hand-based reward. After opening the lock: `jackpot_promo` (live_casino), if a provider jackpot counts as a promotion at all. | Medium | Q3, Q15 |
| Express Cashback \| Bonus (totogaming) | "Sport / Express Cashback \| Bonus / Choose: Bonus or Cashback?" | one `other` | `cashback` + `other`, choice A | `cashback` + `acca_boost`, choice A | **S3.** The card offers a choice between two named rewards, which matches the industry "X or Y" offer. "Cashback" is named. Reading "Bonus" as an acca boost needs the CIS meaning of "express bonus", which the page does not state. | Medium | Q12 |
| Կապիտան Սփին / Captain Spin (totogaming endpoint) | "go after hidden treasures, … try to win millions" | `other` | `event_promotion` | `other` | **GT / OP.** A campaign name with no mechanic. `event_promotion` is a theme. | High | — |
| Բոնուս դեպոզիտից / Bonus from deposit (totogaming page + endpoint) | "Casino / Bonus from deposit / Join, play and win..." | `other` | `reload_bonus` | `other` | **GT / OP.** The item page with the same name is a *first*-deposit welcome bonus, so `reload_bonus` is wrong. The card names a deposit match but no audience. If Q16 creates one deposit-match type, the card becomes that type (casino). | High (S3 wrong) | Q16 |
| Mercedes-Benz GLS 450, other wins + new in Magic Box (vbet.am) | title only | `other` | `prize_draw` | `other` | **GT / OP.** A car is a typical draw prize, but no draw is stated. "Magic Box" points to a mystery box. | Medium | — |
| PROFIT BOOSTER (vbet.com) | title only | `profit_boost_token` | `other` | `profit_boost_token` | **GT / OP.** "Profit boost" names the mechanic in US usage ([Caesars](https://www.caesars.com/sportsbook-and-casino/ma/betting/profit-boost/)). | Medium | — |
| «Khaghaton» random wins promotion (vbet.am) | title only | `prize_drops` | `other` | `prize_drops` | **GT / OP.** "Random wins" is the plain meaning of a prize drop. | Medium | — |
| Stake Showdown (stake.com) | "Get in from as little as $0.50 or buy your seat directly for $1,000" | `tournament` | `other` | `tournament` | **GT / OP.** "Buy your seat" and satellite entry are tournament language ([Replay Poker](https://www.replaypoker.com/blog/?p=876)). | High | — |

### Prize wheels

| Card (vbet.am endpoint) | GT | S3 | OP | Who is right | Check |
|---|---|---|---|---|---|
| «Spin Gifts» «Random Wins Wheel» promotion | `free_spins` (casino) | `other` | `mystery_reward` (casino) | **OP on the type.** The title names a wheel. The spins are most likely the *reward form* of the wheel. Evolution also sells a tool called "Spin Gifts" ([LCB](https://lcb.org/bonuses/evolution-gaming), affiliate source), so the name alone is unclear. GT should become `mystery_reward`; vertical `multi` once the lock is opened. The vbet.com card "SPIN GIFTS" alone stays `free_spins`. | Q4 |
| «Autumn Legends» slot tournaments + random wins wheel + daily wins promotions | `tournament` (casino) + `other` + `other` | `tournament` + `prize_drops` (2 components) | `tournament` + `mystery_reward` + `other` | **OP.** Three named parts make three components, so S3's merge is wrong. Wheel → `mystery_reward`. "Daily wins promotions" names no mechanic → `other`. | Q4 |
| «Drops and Wins» daily tournaments + «Random Wins Wheel» promotions every week | `tournament` (multi) + `other` | `tournament` (casino) + `prize_drops` | `tournament` (multi) + `mystery_reward` | **OP.** The title names tournaments and a wheel, not drops. | Q4 |

### "Freeroll & buy-in tournaments": one component, not two

| Card | GT | S3 | OP | Who is right | Check |
|---|---|---|---|---|---|
| vbet.com list: "€30,000 \| MONTHLY DICE \| FREEROLL & BUY-IN TOURNAMENTS" | one `tournament` (casino) | `freeroll` (poker) + `tournament` | `freeroll` (poker) + `tournament` (multi) | **GT on the count.** It is one monthly series with free and paid events. That fits G2 rule 2.5 ("scheduled events inside one series are not components unless each is claimable alone"). Poker media also report a series as one schedule with one guarantee ([PokerNews](https://www.pokernews.com/news/2020/09/overlay-alert-ggsop-million-2m-gtd-38024.htm)). The runs' `poker` vertical is wrong: the game is backgammon. | Q2, Q18 |
| vbet.am endpoint: same promotion in Armenian | one `tournament` (casino) | `freeroll` + `tournament` | `freeroll` + `tournament` | Same. | Q2, Q18 |
| vbet.com item page: same promotion, full text | one `tournament` (casino) | one `tournament` (multi) | one `tournament` (multi) | **All agree on one component.** Only the vertical differs. The parser is inconsistent across renderings of the same promotion. | Q18 |

### "Drops & Wins": follow the page

Pragmatic Play's Drops & Wins always has two parts: random prize drops and leaderboard tournaments ([Racing Post](https://www.racingpost.com/online-casino/articles/drops-and-wins-slots)). The project rule still says only page words count.

| Card | GT | S3 | OP | Who is right | Check |
|---|---|---|---|---|---|
| Mecca: "TOURNAMENT / £25 million / … Random Weekly Wheel Drops … Drops & Wins" | `prize_drops` + `tournament` | `prize_drops` only | `prize_drops` only, prize_pool 25,000,000 | **GT.** The page itself says "TOURNAMENT", and industry usage confirms the two parts. OP's shared £25 million in one component also breaks the rule on shared amounts. | — |
| vbet.com: "DROPS & WINS" (title only) | `prize_drops` | `other` | `prize_drops` | **GT / OP** under the page-words rule. "Wins" names no mechanic. A professional would know the tournament part exists, but using that knowledge is a policy decision. | Q10 |

### Is it a promotion at all?

A useful test comes from poker: **does the operator add value or change terms outside the normal game?** If yes, it is a promotion. If no, it is the product ([PokerNews](https://www.pokernews.com/strategy/casino-poker-for-beginners-high-hand-bonus-bad-beat-jackpot-21976.htm)).

| Card (fixture) | Page says | GT | S3 | OP | Who is right | Check |
|---|---|---|---|---|---|---|
| Premiere Jackpots (Mecca) | "Games played as part of the regular bingo schedule… Accumulated stakes determine final value." | excluded | `bingo_room_promo` | `bingo_room_promo` | **GT.** A standing jackpot funded by players' stakes is part of the product. | Q9 |
| Jackpot Session (Mecca) | "Join us every evening after 9pm for our brand-new Jackpot Session" | excluded | `other` | `bingo_room_promo` | **GT, weakly.** A new slot in the regular schedule, with no stated added value. Timed sessions can be room promotions, so this is borderline. | Q9 |
| National Bingo Game (Mecca) | "From Thursday 12th February, the National Game jackpot is going up to … £250,000" | excluded | `bingo_room_promo` | `bingo_room_promo` | **Both runs.** A dated increase in prize money is an event, like Buzz Bingo's jackpot nights ([OLBG](https://www.olbg.com/news/buzz-bingos-huge-215000-jackpot-night-confirmed-january-31st)). **GT should change.** | Q9 |
| Mecca Max Promise | free 24-ticket pack if you cannot use a Max board | excluded | `free_bingo_tickets` | `free_bingo_tickets` | **GT.** This is a service guarantee with compensation. It does not encourage play. | Q9 |
| 2 Drinks For £7.50 (Mecca) | drinks offer | excluded | `other` | not listed | **GT / OP.** Not a gambling offer. | — |
| EventBook \| New predictor game at VBET | title only | excluded (both sites) | not listed | `other` (vbet.am) | **Open.** Free predictors with prizes are listed as existing-customer offers ([Goal.com](https://www.goal.com/en-gb/betting/euro-2024-existing-customer-offers/blt05f66a760c63a01d)). If EventBook gives prizes, it is a promotion (`predictor_game`). The title alone reads like a product launch. | Q5 |
| 15% Commission for your referrals to VBET! | title only | excluded (affiliate) | not listed | `refer_a_friend` | **GT, pending a check.** A percentage commission is the affiliate model. But some crypto sites pay *players* a commission on referrals ([European Gaming/BetFury](https://europeangaming.eu/portal/latest-news/2023/10/04/144427/the-best-on-the-market-betfury-gives-1500-for-each-invited-friend/)). OP also broke its own rule, which lists "affiliate programmes" as non-promotions. | Q11 |
| Sub-On (vbet.com, vbet.am) | "New in sports" / "New feature at VBET" | kept as `other` (both) | dropped on vbet.am | kept on vbet.com, dropped on vbet.am | **GT.** Sub-On is the Super Sub mechanic: a free improvement to how a bet is settled, like Early Payout, which the taxonomy already counts. After the rename: `insurance_special` (sports). The drafting rule that excludes "product features" needs one line to say this. | Q8 |

### Other type disagreements

| Card | GT | S3 | OP | Who is right | Check |
|---|---|---|---|---|---|
| Turbo Start (adjarabet item): "first eligible bet… freebets – 100% of the bet"; "100% Cashback in the form of a Freebet" | `cashback` (basis stake) | `risk_free_bet` | `cashback` | **Not S3.** A first-bet refund needs the bet to *lose*, and the page states no loss condition. The page does say "Cashback", so GT is defensible today. In industry terms this is bet-and-get. After adding `bet_and_get`, both this card and daznbet's "won or lost" first bet move there. | Q6 |
| Assurance Buteur (daznbet): "If his substitute scores, your bet wins!" | `money_back_special` | same | same | **All agree.** Nothing is refunded. This is a Super Sub settlement special. The rename to `insurance_special` removes the doubt. | Q8 |
| Multiple Insurance (vbet.com) | `acca_insurance` | same | same | **All agree on the type.** The industry meaning is "one leg loses". The second AI pass noted that this offer may pay when *all* selections lose; that would be unusual. | Q12 |
| €5,000,000 Global Lucky Rush Leaderboard Tournament (vbet.com) | one `leaderboard` | `leaderboard` + `tournament` | one `leaderboard` | **GT / OP.** "Leaderboard tournament" is one thing in vendor usage ([Optimove](https://www.optimove.com/resources/learning-center/gamification-in-igaming)). This case supports the merge in Q1. | Q1 |
| Big League (adjarabet): missions earn draw tickets; daily wheel | 2 leaderboards, 2 draws, 1 wheel | adds 2 `missions_challenges`, drops the wheel | same types, different order | **GT.** G2 rule 2.6 treats missions that only earn draw tickets as conditions. S3 also dropped a stated wheel. OP's difference is order only, which the position-based scorer counts as type errors ([score.ts](../scripts/eval/score.ts)). | — |

**Scorecard of the disputed cases** (the rows above, counted once per card):

| Outcome | Cases |
|---|---|
| GT right (alone, or together with one run) | Toto League, JAQKpot, Blackjackpot (today), Captain Spin, Bonus from deposit, Mercedes Magic Box, PROFIT BOOSTER, Khaghaton, Stake Showdown, Monthly Dice ×3 (count), Mecca Drops & Wins, vbet.com Drops & Wins, Premiere Jackpots, Jackpot Session, Max Promise, Drinks, Sub-On, Turbo Start (today), Lucky Rush, Big League |
| OP right against GT | the four wheels (type only; the vertical waits on Q3) |
| Both runs right against GT | National Bingo Game |
| S3 right against GT | Express Cashback \| Bonus |
| Open until an expert answers | EventBook, 15% commission, Monthly Dice vertical, Predictor (waits for the new type) |

The pattern is clear. **OP's remaining errors mostly come from reading a type out of one suggestive word** ("league", "format", "event", "express") that does not settle the mechanic in industry usage. "Wheel" is the exception: it does name the mechanic. **S3's errors go both ways.** It reads types from single words, and it also returns `other` for six cards whose titles do name the mechanic.

## Ground-truth changes, in order

**Change now** (no taxonomy change needed):

| Fixture | Entry | Change | Basis | Check |
|---|---|---|---|---|
| totogaming.am-2026-11-13 (and the -14 endpoint, if it carries the card) | Express Cashback \| Bonus | one `other` → `cashback` (sports, choice_group A) + `other` "Բոնուս" (choice_group A) | choice structure; "Cashback" is named | Q12 |
| meccabingo.com-2026-11-13 | National Bingo Game | excluded → `bingo_room_promo` (bingo) | dated jackpot increase | Q9 |
| meccabingo.com-2026-11-13 | Lucky Rush | add `prize_pool` 5000000 | "Jump into the £5M prize pool"; matches vbet.com Lucky Rush and the headline-amount rule in [rules.ts](../packages/parser/src/rules.ts) | — |
| vbet.am-2026-11-14, vbet.com-2026-11-13 and its item page | Non-Stop Drops tournament component | `casino` → `multi`, unless the page text says "slot" | PROVENANCE rule: "only slot tournaments get `casino`"; the vbet.am "Drops and Wins" tournament is already `multi` | — (owner checks the page text) |

**Change after the taxonomy decisions:**

| Decision | GT entries affected |
|---|---|
| Open `mystery_reward` to all verticals (Q3, Q4) | vbet.am Powerful Wheel, Autumn Legends wheel, Drops and Wins wheel → `mystery_reward` (multi); «Spin Gifts» «Random Wins Wheel» `free_spins` → `mystery_reward`; Mecca "Everyone's A Winner" scratch card → `mystery_reward` (bingo) |
| Open `jackpot_promo` (Q3, Q15) | Increasing Blackjackpot → `jackpot_promo` (live_casino); SPORT JACKPOT / SPORTS JACKPOT → `jackpot_promo` (sports), if they count as promotions (Q9) |
| Add `predictor_game` (Q5) | vbet.am Freebet \| Predictor \| Euro Cups Challenge; EventBook on both sites, if prizes are confirmed |
| Add `bet_and_get` (Q6) | adjarabet Turbo Start; daznbet first bet "gagné ou perdu" |
| Widen `money_back_special` → `insurance_special` (Q8) | vbet.com and vbet.am Sub-On `other` → `insurance_special` (sports); daznbet Assurance Buteur renamed |
| Freeroll into tournament; backgammon vertical (Q2, Q18) | Monthly Dice ×3: add the free-entry field; set the agreed vertical |
| Merge leaderboard and tournament (Q1) | all 9 `leaderboard` and 28 `tournament` components become one type; the Lucky Rush split question disappears |
| Retire `deposit_match_spins`, `wager_free_reward`, `event_promotion`, `happy_hour`, `game_show_promo` (Q17, Q20) | none (the GT never uses them) |

**Write down as rules** (internal, no expert needed). The notes found GT choices that are not written as rules, so a run can be "wrong" on one site and "right" on another for the same wording: `recurrence` versus `settlement_period` for a "daily/weekly cashback"; title versus teaser in `unclassified_wording`; and `payout_form: bonus` on some welcome bonuses but not others ([PROVENANCE](../fixtures/PROVENANCE.md)). The `other` type also cannot hold a headline prize pool today ([schema.ts](../packages/domain/src/schema.ts)).

## Conclusion

Many of the parser's "type errors" are **faults in the taxonomy, not in the model**. The type-accuracy threshold is 95%. OP reached 90.8% and S3 89.1% ([PROGRESS.md](../PROGRESS.md)). Of the 51 `other` components in the GT (31% of 164), about a dozen sit there because a type is locked to the wrong vertical, a mechanic has no type (predictor, settlement special), or the list mixes axes. Fixing the taxonomy first, then re-drafting those entries, should move both the GT and the parser towards the same answers without lowering any threshold. Tuning prompts against the current list would teach the parser to work around locks that professionals would not recognise. Two of OP's misses are also only order differences, which the position-based scorer counts as type errors; they say nothing about the taxonomy.

The deeper tension is a matter of policy. Professionals classify with knowledge the page does not state: Drops & Wins always has a tournament part, Spin & Go formats are products, and "express bonus" means an acca boost in CIS markets. The project's no-inference rule rightly forbids this for *field values*. It is less clear that it should forbid recognising a **known network campaign or a known game format**. A short, cited list of such recognisable names, kept like the compliance ruleset, would let the system act like a professional while every classification still traces to a source. That decision belongs to the owner, after the professionals answer Q10 and Q14.

## Questions for the professionals

1. **Leaderboard vs tournament.** Should these be one type ("ranked competition") with scoring and entry fields? Or two types, split as "ranking of normal play" (races, slot tournaments) versus "structured event with its own entry and format" (poker or backgammon tournaments)? Is a "slot tournament" a leaderboard?
2. **Freeroll.** Is "freeroll" a free-entry attribute of a tournament, or its own type? Is the word used outside poker (backgammon, slots)?
3. **Vertical locks.** Should wheels and mystery prizes, prize drops, jackpots and rakeback be allowed in every vertical (live casino, bingo, sports, poker)?
4. **Wheels.** Is a title with only the word "wheel" (for example "Powerful Wheel") enough to call it a wheel or mystery-prize promotion? For "«Spin Gifts» «Random Wins Wheel»", is the mechanic the wheel (with spins as the prize) or free spins?
5. **Predictors.** Are free-to-play predictor games (Super 6 style; "Predictor | Euro Cups Challenge"; VBET EventBook) promotions? Should they have their own type?
6. **Bet-and-get.** "First bet refunded as a free bet, win or lose" (adjarabet Turbo Start, daznbet): do professionals ever call this cashback? Should it be a separate "bet-and-get" type, together with "Bet £10 get £30"?
7. **Risk-free label.** Should the `risk_free_bet` type be renamed "first-bet refund" (no-sweat), given the UK and US wording rules?
8. **Settlement specials.** Are Super Sub, VBET Sub-On and daznbet "Assurance Buteur" (the bet wins if the substitute scores) promotions or product features? Should they share one type with money-back specials such as "refund on a 0-0 draw"?
9. **Jackpots and bingo extras.** Which of these are promotions: a standing room jackpot (Mecca Premiere Jackpots), a new nightly jackpot session, a dated jackpot increase (National Bingo Game to £250,000), a sportsbook "4-level growing jackpot", and a service guarantee paid in free tickets (Mecca Max Promise)?
10. **Known campaign names.** May the system classify a bare title such as "DROPS & WINS" using known industry structure (drops + tournaments)? Or only by the words shown on the page?
11. **Referral commission.** Is "15% commission for your referrals" a player refer-a-friend promotion or a B2B affiliate programme? How do you tell them apart from a title?
12. **Express wording.** In Armenian or CIS usage, does "Express Bonus" mean an acca boost? Is "Express Cashback | Bonus — choose Bonus or Cashback" two rewards in a choice? Does "Multiple Insurance" ever pay when *all* selections lose?
13. **"League".** Does "Toto League — play, collect points, get prizes" describe a ranking competition, a loyalty points scheme, or neither?
14. **Game format or promotion.** Is Stake Poker "JAQKpot! — Spin to win, up to $1,000,000, a brand-new format" a poker game format (product) or a promotion?
15. **Provider jackpots.** Is a provider side-bet jackpot advertised by an operator ("Increasing Blackjackpot from BetConstruct to Live Casino") a promotion?
16. **Deposit bonuses.** Should welcome, reload and high-roller deposit bonuses be one "deposit match" type with audience and threshold fields? What should a card that says only "Bonus from deposit" be?
17. **Attributes, not types.** Do you agree to retire `deposit_match_spins` (always two components), `wager_free_reward` (a wagering field), `event_promotion` (a theme) and `happy_hour` (a time window)?
18. **Backgammon.** Which vertical does a backgammon or dice tournament belong to? Should the taxonomy add a "skill games" vertical? Under UKGC, which product type is it?
19. **Coverage gaps.** Should the poker list add splash pots / cash drops and high-hand bonuses (widening "bad beat jackpot" to "poker hand jackpot")? Do `payment_method_bonus`, `high_roller_bonus`, `free_play` and `live_bet_bonus` appear often enough in real promotion pages to keep?
20. **Live casino.** Should `game_show_promo` and `live_table_promo` be replaced by the generic types limited to live casino, keeping only a "hand or outcome bonus" type (lucky cards, blackjack hand bonuses)?
