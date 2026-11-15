# Industry taxonomies and classification systems for iGaming promotions and bonuses

Research date: 2026-11-14. About 22 search/fetch calls. Most vendor bonus-engine documentation is behind operator logins; where only trade press or third-party reviews were available, this is marked.

---

## 1. Bonus engines and platforms: what bonus or campaign types do they define?

### Takeaway
Only SOFTSWISS publishes a clear, named bonus-type list (sportsbook). The other platforms (BetConstruct, EveryMatrix, Altenar, Kambi, Playtech, etc.) publish only marketing summaries; their real type lists are inside operator back offices. Where lists exist, platforms classify by **reward instrument** (wager/bonus money, freebet, free spins, cash, odds boost, insurance/cashback) and keep sportsbook and casino lists separate. They do not use a 40+ type catalogue; they use roughly 4 to 10 engine primitives plus configuration.

### Cited Findings

**SOFTSWISS Sportsbook (most complete public list; page updated 28 Feb 2024)**
- "Standard" sports betting bonus types: **Wager Bonus** (sub-types: **Sign-Up Bonus**, **Events bonuses**), **Express Bet of the Day**, **Comboboost**, **Freebet** (sub-types: **No Risk**, **AllWin**, **OnlyWin**), **Bet Insurance Bonus** (body heading: "Bet Insurance"), **Cashback Bonus** — [SOFTSWISS Knowledge Base](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)
- Freebet sub-type definitions: No Risk = losing stake returned as cash, winnings paid; AllWin = bet uses company funds not shown in wallet, winnings credited as cash; OnlyWin = only profit (winnings minus stake) paid as cash — [SOFTSWISS Knowledge Base](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)
- Cashback Bonus is described as a partial refund of losses, "often limited to specific sports, competitions, or games", and **paid as a freebet or wager bonus** (i.e., one mechanic delivers its value through another instrument) — [SOFTSWISS Knowledge Base](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)
- Bet Insurance: "Some brands sell it as a paid option rather than a bonus" — [SOFTSWISS Knowledge Base](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)
- SOFTSWISS "exclusive" types: **Hunting Bonus**, **Hunting Tournaments**, **Lootbox Bonuses**, **Freebet Booster** — [SOFTSWISS Knowledge Base](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)

**SOFTSWISS Casino Platform (trade-press interview, 2021, not product docs)**
- Operators can issue "sign-up bonuses, deposit bonuses, cash back bonuses, birthday bonuses, etc."; no-deposit bonuses issued on email-confirmed registration; comp points are of two types, "status and redeemable" — [CasinoBeats, 30 Jul 2021](https://casinobeats.com/2021/07/30/softswiss-how-bonuses-are-keeping-players-in-the-game/)
- The SOFTSWISS Bonus API lets clients "create and provide free spins, cash and lootbox bonuses tied to various events" — [iGaming Business](https://igamingbusiness.com/company-news/casino-platform-launches-bonus-api/)

**BetConstruct (Spring BME) — NOT verified from primary docs**
- The public Spring BME product page names no bonus types at all (only "Special Offer", "Regional Offers", CRM, affiliate marketing) — [BetConstruct Spring BME](https://www.betconstruct.com/spring-bme)
- A third-party review lists the Spring bonus engine's types as "Deposit bonus, Free spins, Cashback, Loyalty rewards" and describes it as a "Native Multi Product Bonus Engine" managed through SpringBME — [igamingplatformproviders.com review](https://igamingplatformproviders.com/review/betconstruct) (secondary source; unverified)
- BetConstruct's own blog confirms free spins with configurable wagering; its calculator example shows a 29x requirement costing the operator and 35x generating revenue — [BetConstruct product blog](https://www.betconstruct.com/product-blog/igaming-marketers-guide-introduction-to-the-free-spin-and-bonus-calculator)
- BetConstruct free-spins jackpot feature (2020): operators choose slot sets, set wagering, or allow cash-out without restriction — [CasinoBeats, 14 May 2020](https://casinobeats.com/2020/05/14/betconstruct-introduces-free-spins-jackpot-function/)
- No official VBET bonus terms were found that name BetConstruct bonus types, and no source tied VBET to BetConstruct — searches returned only third-party review sites (e.g., [Sigma VBET review](https://sigma.world/play/sports-betting/vbet-review/))

**EveryMatrix BonusEngine (trade press only)**
- Relaunched 2020 "across casino and sports"; features named include cross-product bonusing, stacked bonuses, campaign scheduling and recurrence; rewards triggered by wagering targets include free spins and free bets — [European Gaming, 21 Sep 2020](https://europeangaming.eu/portal/latest-news/2020/09/21/78058/everymatrix-relaunches-bonusengine-solution-across-casino-and-sports/); [SBC News, 22 Sep 2020](https://sbcnews.co.uk/europe/2020/09/22/everymatrix-relaunches-bonusengine-as-central-hub-for-operator-incentives/)
- No named type list found.

**Altenar sportsbook bonus engine (27 Jun 2025)**
- Types named: **"Deposit Bonus"**, **"Risk-Free Bets"**, **"Multiple Bonus"** (also called accumulator bonus; bonus grows with number of legs), **"Cashback"**; "custom VIP campaigns" treated as a campaign option, not a type — [Altenar blog](https://altenar.com/blog/sportsbook-features-guide-bonus-engine/)

**Atlaslive (platform vendor content hub, 5 Nov 2025) — vertical-split list**
- Casino: Cashback or Lossback; Free Spins / Cash Drops; Loyalty and VIP Programs; No-Deposit Bonus; Reload or Recurring Bonuses; Tournaments and Leaderboards; Wager-Free or "True Cash" Bonuses; Welcome Deposit Bonus — [Atlaslive](https://atlaslive.tech/content-hub/types-of-bonuses-in-online-casino-and-sports-betting-platforms-compliance-landscape)
- Sportsbook: Bet & Get or Free Bet Credits; Deposit Match Bonuses; Early Payouts; Event-Based Promotions; Insurance or Money-Back Specials; Parlay or Accumulator Boosts; Profit Boosts and Odds Boosts; Win-Streak and Mission-Based Rewards — [Atlaslive](https://atlaslive.tech/content-hub/types-of-bonuses-in-online-casino-and-sports-betting-platforms-compliance-landscape)
- Grouping: by product vertical (casino vs sportsbook), plus a glossary (Contribution Table, Sticky vs Non-Sticky, Wagering Requirement) and a jurisdiction section; welcome packages / bundles are **not** discussed — each bonus is a single mechanism — [Atlaslive](https://atlaslive.tech/content-hub/types-of-bonuses-in-online-casino-and-sports-betting-platforms-compliance-landscape)

### Inferences
- Engines classify along three axes that are often mixed in one list: (a) **reward instrument** (bonus money with wagering, freebet, free spins, cash, comp points), (b) **trigger / eligibility** (sign-up, deposit, event, birthday, loyalty), and (c) **bet modifier** (odds/profit boost, combo boost, insurance, early payout). A 43-type taxonomy that separates "type" from component terms is finer than any public engine list, but compatible with it.
- Freebet settlement variants (SOFTSWISS No Risk / AllWin / OnlyWin; industry SNR vs SR) are treated as **sub-types or parameters of one type**, not as separate types. A taxonomy that makes them separate types would diverge from vendor practice.
- Cashback "paid as a freebet or wager bonus" shows vendors separate the **mechanic** (loss refund) from the **payout instrument**. This supports a component model where the reward form is a field, not part of the type name.
- Vendors keep sportsbook and casino lists separate; no vendor list found has live casino, poker or bingo as separate verticals. Splitting live casino from casino is finer than vendor practice (likely fine, but not industry-standard).

### Gaps
- BetConstruct Spring BME official bonus-type names (login-only back office). Not verified.
- Pronet Gaming, Kambi Bonus Engine, Playtech IMS, GAN, Aspire Global, Gamingtec, Digitain: no public type lists found in this pass (Kambi search returned nothing Kambi-specific).
- Totogaming and Adjarabet platform vendor: not checked.

---

## 2. Competitor-intelligence and promotion benchmarking services

### Takeaway
No analyst-grade promotion taxonomy from H2, Eilers & Krejcik or similar was found in public sources (likely paywalled). The only public "trackers" are US consumer affiliate sites, which categorise loosely by instrument (bonus bets, profit boost, odds boost, deposit match).

### Cited Findings
- Sports Betting Dime publishes a daily table of boosted bets per sportsbook with regular odds, boosted odds and percentage change in profit — [SportsBettingDime daily boosts](https://www.sportsbettingdime.com/promos/daily-boosted-odds/)
- Affiliate definitions: odds boost = raised price on a selected market for limited time; profit boost = increased potential profit on an eligible bet up to a maximum — [Legal Sports Report](https://www.legalsportsreport.com/sportsbook-promos/)
- Bonus bets pay only profit; profit boost tokens expire after 14 days (example terms) — [CBS Sports](https://www.cbssports.com/betting/news/sportsbook-promos)
- Typical US "bet & get" headline structure with alternative rewards in one offer: "Bet $25, Get $50 in Bonus Bets or 200% Profit Boost" — [Yahoo Sports](https://sports.yahoo.com/betting/promos/article/betparx-promo-code-yahoobonus-bet-25-get-50-in-bonus-bets-or-200-profit-boost-for-fridays-nba-cup-195500645.html)

### Inferences
- The US "X or Y" headline is a real-world case of a choice between components inside one offer, which matches a `choice_group` concept.
- The absence of a public benchmarking taxonomy suggests BetPromoAI's taxonomy has no direct published competitor to align with; alignment must come from engines, regulators and academic coding frames.

### Gaps
- H2 Gambling Capital, Eilers & Krejcik, GamblingCompliance / Vixio, Optimove benchmark, Odds Assist, "Bonus intelligence" tools: no public category lists found; probably paywalled or not published.

---

## 3. CRM and gamification vendors: campaign and mechanic taxonomies

### Takeaway
CRM/gamification vendors do not define bonus types themselves. They define **engagement mechanics** (missions, tournaments, mini-games, shops, levels) and pass rewards through to the operator's external bonus engine. This is a separate layer from the bonus type.

### Cited Findings
- Gamanza reward types (verbatim names): **Tokens**, **XP Points**, **Boosters** (Level Booster, Mission Booster, Token Booster), **Bonus Offers** ("existing bonus configurations from your external Bonus Engine"), **External Rewards**, **Cash Rewards**, **Minigames**; not grouped by casino or sports — [Gamanza Engage docs](https://resources.gamanzaengage.com/gamification/reward-types)
- Fast Track Rewards: tiered loyalty journeys with XP, missions, unlockables, virtual currencies and shops — [Fast Track Rewards](https://www.fasttrack.ai/en/landing/rewards); Tournaments added with real-time leaderboards — [Fast Track blog](https://www.fasttrack.ai/en/blog/fast-track-adds-tournaments-feature-in-major-boost-to-player-engagement)
- Fast Track knowledge base indexes "Rewards Triggers", "Credit Reward Action", "Event Requirements for Loyalty and Challenges", but its public index does not name bonus types or classify by product — [Fast Track KB](https://www.fasttrack.ai/en/resources/knowledge-base/rewards/bonuses)
- Smartico mechanics: missions, challenges, badges, tournaments, raffles, spin-the-wheel, levels, mini-games — [iGaming Business](https://igamingbusiness.com/marketing-affiliates/crm/smartico-unlock-the-power-of-crm-and-gamification)
- Optimove gamification: minigames, missions, currencies, badges, tournaments, promotions (vendor marketing) — [Optimove](https://www.optimove.com/optimove-vs-smartico)
- Xtremepush documents separate "Loyalty Reward Types" and a "Bonus engine integration guide" (not fetched in detail) — [Xtremepush docs](https://docs.xtremepush.com/docs/loyalty-reward-types)

### Inferences
- Industry practice is two-layer: **mechanic / container** (tournament, mission, wheel, loyalty level) and **reward** (a bonus-engine bonus: free spins, freebet, bonus money, cash). A promotion taxonomy that has "tournament" and "free spins" as sibling types mixes the two layers. A component model handles this if a tournament component can carry its prize as a reward field.

### Gaps
- Xtremepush reward type list not fetched. Smartico and Optimove official docs not checked (only trade press and marketing).

---

## 4. Regulators: how promotions are classified by product and vertical

### Takeaway
Regulators classify by **product type**, not by bonus mechanic. UKGC uses four product types (betting, bingo, casino, lotteries) and, from 19 January 2026, bans mixing them inside one incentive and caps wagering at 10x. Sweden limits bonuses to the first time a player plays. The Netherlands bans any loss-linked bonus. Australia bans sign-up and refer-a-friend inducements. None of them defines a list of bonus types.

### Cited Findings
**UK Gambling Commission**
- Ban on "the mixing of product types (for example, betting, bingo, casino and lotteries) within incentives"; applies to "promotional offers, for new and existing customers"; the consultation's example of a mix is free bets combined with free casino spins — [UKGC consultation response](https://www.gamblingcommission.gov.uk/consultation-response/autumn-2023-consultation-proposed-changes-to-lccp-and-rts-socially/executive-summary-socially-responsible-incentives-consultation-response)
- "wagering requirements capped to a maximum of 10 times in promotional offers"; options consulted were 1x, 5x, 10x or a full ban on wagering requirements for bonus funds — [UKGC consultation response](https://www.gamblingcommission.gov.uk/consultation-response/autumn-2023-consultation-proposed-changes-to-lccp-and-rts-socially/executive-summary-socially-responsible-incentives-consultation-response)
- Effective date: "These new elements of the LCCP will come into effect on 19 January 2026" — [UKGC](https://www.gamblingcommission.gov.uk/consultation-response/autumn-2023-consultation-proposed-changes-to-lccp-and-rts-socially/executive-summary-socially-responsible-incentives-consultation-response); **conflict:** Bird & Bird says 19 December 2025 — [Bird & Bird](https://mediawrites.twobirds.com/post/102k6s4/gambling-commission-introduces-new-rules-on-consumer-promotional-offers). The UKGC primary source should win.
- The UKGC page does not define "bonus", "free bet", "incentive" or "product type", and does not say whether 10x is per bonus or per offer — [UKGC](https://www.gamblingcommission.gov.uk/consultation-response/autumn-2023-consultation-proposed-changes-to-lccp-and-rts-socially/executive-summary-socially-responsible-incentives-consultation-response)
- Bird & Bird paraphrase: the rules "will prevent Licensees from including more than one type of gambling product within a single incentive"; "incentive" = "activities that encourage a person to gamble" — [Bird & Bird](https://mediawrites.twobirds.com/post/102k6s4/gambling-commission-introduces-new-rules-on-consumer-promotional-offers)

**Sweden (Spelinspektionen)**
- 14 kap. 9 § spellagen: a licence holder may offer a bonus only the first time a player plays; bonus defined (2 kap. 3 § 3) as "a discount or similar financial incentive that is directly linked to the game" (translated) — [Linköping court ruling, 2021](https://www2.spelinspektionen.se/globalassets/dokument/ovriga-dokument/domar/linkoping-fr-11116-20-dom-2021-09-21.pdf); [iGaming Business](https://igamingbusiness.com/legal-compliance/sweden-warns-licensees-to-respect-bonus-restrictions/)
- The regulator has applied the rule to recurring cashbacks, recurring deposit bonuses and VIP programmes — [ComeOn sanction decision, 2021](https://www.spelinspektionen.se/globalassets/dokument/tillsynsbeslut/varning-anmarkning/comeon-sweden-ltd---beslut-om-varning-och-sanktionsavgift-bonuserbjudanden-2021-02-15.pdf); [Hajper decision](https://www.spelinspektionen.se/globalassets/dokument/tillsynsbeslut/varning-anmarkning/hajper-ltd---beslut-om-varning-och-sanktionsavgift-bonuserbjudanden-omsorgsplikt-2021-02-15.pdf)

**Netherlands (KSA)**
- Cashback bonuses that return part of losses are banned; KSA chair (Feb 2024): "any bonus that is in any way linked to a loss is prohibited" — [SBC News, 2 Feb 2024](https://sbcnews.co.uk/europe/2024/02/02/ksa-doubles-down-on-loss-based-cashback-bonus-restrictions/); [SBC News, 30 Nov 2022](https://sbcnews.co.uk/marketing/2022/11/30/ksa-orders-operators-to-stop-providing-cashback-bonuses/)
- New rules in force 1 October 2024 (Administrative Rule on Responsible Gaming 2024; spending-limits regulation) — [KSA effect measurement PDF](https://kansspelautoriteit.nl/sites/default/files/2026-03/Measurement%20of%20effect%20on%20online%20gambling%20-%20New%20rules%20to%20protect%20players%202024.pdf); bonus-specific provisions not confirmed.

**Australia (National Consumer Protection Framework)**
- Providers "must not offer credit, vouchers or other rewards to an account holder as an inducement" (direct marketing), and "must not offer free bets unless the winnings from that bet can be withdrawn" — [VGCCC](https://www.vgccc.vic.gov.au/for-gambling-providers/bookmakers/national-consumer-protection-framework)
- Inducements to open an account or refer a friend are prohibited; bonus-bet winnings must be withdrawable and not subject to turnover — [Responsible Gambling Victoria](https://responsiblegambling.vic.gov.au/about-us/news-and-media/gambling-ministers-agree-stronger-online-gambling-protections)

### Inferences
- UKGC's unit of regulation is the **single incentive** (the whole offer). The mixed-product test is applied across its parts. This supports a model where an offer is one promotion with components, each component carrying its own vertical — the offer-level check then becomes "are component verticals in more than one UKGC product type".
- UKGC product types (betting / bingo / casino / lotteries) do not map one-to-one to the 6 verticals (cross-vertical, sports, casino, live casino, poker, bingo). Live casino maps to casino. Poker is not named (consistent with the open question in CLAUDE.md). "Cross-vertical" is not a regulator category.
- Swedish and Dutch rules make **recurrence** and **loss linkage** compliance-relevant attributes. A taxonomy needs these as explicit fields (e.g., "new vs existing customer", "loss-based"), not only as type names.

### Gaps
- Exact LCCP SR Code wording (in force text), and whether 10x applies per component or per offer: not confirmed from UKGC.
- MGA bonus classification: not researched in this pass.
- Armenian rules on bonuses: not researched; no source found.

---

## 5. How the industry handles multi-part offers (welcome packages, deposit match + free spins, bet & get)

### Takeaway
At marketing level a welcome package is presented as one offer. At engine and T&C level it is a set of separate bonuses or stages, each with its own match rate, cap, minimum deposit, wagering, expiry and opt-in. Free spins inside a package usually have their own wagering. Regulators (UKGC) treat the whole package as one incentive.

### Cited Findings
- Flush: each of the first three deposits has its own match percentage and maximum, with manual opt-in per deposit — [Flush help centre](https://intercom.help/flush/en/articles/8291022-flush-welcome-bonus)
- Mostbet guide: "Each deposit tranche starts its own 30-day wagering window independently" — [Intercom guide (affiliate)](https://intercom.help/bestpromo/en/articles/16579323-mostbet-casino-bonus-2027-4-deposit-package-free-spins-what-the-code-actually-unlocks)
- Marathonbet casino package: bonus credit reported at 35x, spin winnings at 30x (different wagering per part) — [Intercom guide (affiliate)](https://intercom.help/promocodebonus/en/articles/16207572-marathonbet-bonus-code-welcome100-casino-package-terms-2026)
- Wildz: "Sports welcome bonus 100% match up to 100 + 5 free bets" — one offer, two instruments — [Wildz help centre](https://intercom.help/wildz-help-center/en/articles/11892433-sports-welcome-bonus-100-match-up-to-100-5-free-bets)
- VBET UK offer combines £10 in free bets and 20 free spins in one promotion (headline) — [Sports Mole](https://www.sportsmole.co.uk/online/betting-offers-uk/vbet-promo-code-10-in-free-bets-20-free-spins/) (note: this is a cross-product structure of the kind UKGC now bans; the page may predate 19 Jan 2026)
- SOFTSWISS Freebet Booster is "given alongside a standard freebet" — an engine-level linked second bonus — [SOFTSWISS](https://www.softswiss.com/knowledge-base/sports-betting-bonus-types/)
- Atlaslive's vendor list does not discuss bundles; each bonus is one mechanism — [Atlaslive](https://atlaslive.tech/content-hub/types-of-bonuses-in-online-casino-and-sports-betting-platforms-compliance-landscape)

### Inferences
- "One promotion, many components, each with own type, vertical and terms" matches how T&Cs and engines actually work (separate bonus records with separate wagering), while keeping the marketing-level grouping that users see. This is industry-consistent.
- Per-component wagering is common, so the 10x cap question (per component vs per offer) is a real ambiguity, not a theoretical one.

### Gaps
- No platform's technical docs describing how a package is stored internally (one parent with children vs independent bonuses linked by campaign) were found.

---

## 6. Academic and marketing taxonomies of gambling promotions

### Takeaway
The main published taxonomy is Hing et al. (2015) for the Victorian Responsible Gambling Foundation: 223 Australian sports/race betting inducements coded into 15 generic types (16 headings in the report body). Other studies use coarser frames (better odds, reduced risk, cash back, bonus bet).

### Cited Findings
- Hing, N., Sproston, K., Brading, R., & Brook, K. (2015). *Review and analysis of sports and race betting inducements*. Victorian Responsible Gambling Foundation. 30 brands, 223 inducements, "15 generic types" — [silo.tips copy of report](https://silo.tips/download/review-and-analysis-of-sports-and-race-betting-inducements)
- Chapter 4 headings and shares: Refund/stake back offer (27%); Sign up offer (13%); Bonus or better odds (13%); Bonus or better winnings (12%); Multi bet offer (9%); Winnings paid even if you don't win (7%); Happy hour (or similar) offer (4%); Match (or partially match) your stake/deposit (4%); Cash rebate (no play through required) (4%); Refer a friend offer (3%); Free bets (selected punters) (2%); Other free bets (e.g. predict the outcome of a match) (2%); Mobile betting offer (1%); Reduced commission (1%); Competitions (where payout is in bonus bets) (share not seen); Click to call bonus (share not seen) — [silo.tips copy](https://silo.tips/download/review-and-analysis-of-sports-and-race-betting-inducements). Note: 16 headings vs "15 generic types" in the summary; the source copy was truncated.
- Structural features coded: brand and onshore/offshore status; incentive type; monetary value; sporting or racing activity; terms and conditions (play-through, jurisdiction, betting medium restrictions); responsible gambling messaging; only 12% carried RG messages — [silo.tips copy](https://silo.tips/download/review-and-analysis-of-sports-and-race-betting-inducements)
- Psychophysiological study coded inducement types as better odds, reduced risk (partial or total stake refund if bet loses and a secondary condition is met), cash back, and bonus bet; reduced-risk and cash-back drew more fixations — [ScienceDirect, Biological Psychology](https://www.sciencedirect.com/science/article/abs/pii/S0167876019305434)
- Systematic review of sports betting advertising content analyses grouped themes as "temptation to gamble", "promotion characteristics of gambling", "regulating gambling advertising" — [ResearchGate](https://www.researchgate.net/publication/358834646_Sports_Betting_Advertising_A_Systematic_Review_of_Content_Analysis_Studies)
- Rapid review of emergent gambling advertising states no prior review had provided a taxonomy of gambling advertising characteristics; one sub-theme is "financially incentivising content", mostly tied to sports betting — [BMC Public Health, 2021](https://bmcpublichealth.biomedcentral.com/articles/10.1186/s12889-021-10805-w)

### Inferences
- Hing et al. code **one type per inducement** and separately code structural features (value, sport, T&Cs). They have no component model. BetPromoAI's component model is richer than the academic frame, but its sports types should be checkable against these 15–16 categories (refund/stake back, better odds, better winnings, multi bet, early payout ("winnings paid even if you don't win"), deposit match, cash rebate, refer a friend, free bets, competitions/predictors).
- Academic taxonomies are sports/racing-only; no casino-promotion taxonomy of comparable rigour was found.

### Gaps
- Hing et al. (2017) "The structural features of sports and race betting inducements" (International Gambling Studies) — full text not read ([Academia.edu copy](https://www.academia.edu/28501138/The_structural_features_of_sports_and_race_betting_inducements_Issues_for_harm_minimisation_and_consumer_protection)).
- Newall et al., Rossi & Nairn, ASA/CAP research on inducement categories: not reached in this pass.
- Definitions for each Hing et al. category were not in the excerpt.
