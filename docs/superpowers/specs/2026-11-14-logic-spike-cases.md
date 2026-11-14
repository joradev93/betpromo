# Logic classification spike — cases (2026-11-14)

Answers given by an AI from page text, not reviewed by an expert. Seed for the domain tests and the
ground-truth re-draft (design section 7). Rows are computed by the v0 rules in the design.

| Site | Promotion (component) | Current GT type | attaches_to | earned_when | effect | reward_form | Row | Evidence |
|---|---|---|---|---|---|---|---|---|
| totogaming.am | Կոմբի Բուսթ [Combi Boost] | `acca_boost` | accumulator | bet_wins | extra_winnings | bonus | Accumulator winnings boost | express bets ... increase the winnings up to 40% ... Bonus |
| vbet.am | ՄԻՆՉԵՎ 100% ԷՔՍՊՐԵՍ ԲՈՆՈւՍ [Up to 100% Express Bonus] | `acca_boost` | accumulator | not_stated | extra_winnings | bonus | Accumulator winnings boost | title: 'up to 100% express bonus' |
| vbet.com | GET UP TO 100% EXTRA CASH FOR MULTIPLE BETS | `acca_boost` | accumulator | not_stated | extra_winnings | cash | Accumulator winnings boost | title: 'extra cash for multiple bets' |
| daznbet.fr | MULTIBOOST | `acca_boost` | accumulator | bet_wins | extra_winnings | cash | Accumulator winnings boost | dès 3 sélections, tes gains sont boostés en cash |
| vbet.com | UP TO 100% MULTIPLE INSURANCE | `acca_insurance` | accumulator | bet_loses | stake_back | free_bet | Accumulator loss refund | Free Bet ... if it loses with all selections |
| vbet.com | UP TO 100% MONEY BACK ON MULTIPLES | `acca_insurance` | accumulator | bet_loses | stake_back | not_stated | Accumulator loss refund | title: 'money back on multiples' |
| stake.com | Stream Fighters 5 Refund | `risk_free_bet` | single_bet | bet_loses | stake_back | bonus | Bet refund on loss | Lose your first ... bet and get up to $10 back as a bonus |
| adjarabet.am | Turbo Start | `cashback` | single_bet | any_result | reward | free_bet | Bet and get (reward whatever the result) | first eligible bet ... freebets – 100% of the bet |
| daznbet.fr | Ton 1er pari doublé | `cashback` | single_bet | any_result | reward | free_bet | Bet and get (reward whatever the result) | peu importe le résultat ... remboursé en BonusBets |
| stake.com | NFL - 3rd Quarter Lead Refund | `money_back_special` | single_bet | match_event | stake_back | not_stated | Stake back on a match event | leading by 10+ after three quarters ... refund if they lose |
| daznbet.fr | ASSURANCE BUTEUR | `money_back_special` | single_bet | match_event | paid_as_winner | not_stated | Bet paid as winner on a match event | si son remplaçant marque, ton pari sera gagnant |
| daznbet.fr | GARANTIE PLUS | `early_payout` | single_bet | match_event | paid_as_winner | not_stated | Bet paid as winner on a match event | ton équipe mène de 2 buts ➡️ ton pari est gagnant |
| vbet.com | 2 GOALS AHEAD | `early_payout` | not_stated | match_event | not_stated | not_stated | Not enough information | title only: '2 goals ahead' |
| vbet.com | SUB-ON \| NEW IN SPORTS | `other` | not_stated | not_stated | not_stated | not_stated | Not enough information | title only |
| stake.com | LoL Worlds - Odds Boost | `boosted_odds` | selection | not_stated | better_odds | not_stated | Odds boost on a selection | boosting the favourite's Map 1 Winner odds by 10% |
| stake.com | RO-KO Special - Odds Boost | `boosted_odds` | selection | not_stated | better_odds | not_stated | Odds boost on a selection | 50% boosted odds on Kohli or Rohit |
| vbet.com | PROFIT BOOSTER | `profit_boost_token` | not_stated | not_stated | extra_winnings | not_stated | Not enough information | title only: 'profit booster' |
| totogaming.am | Cashback Sport | `cashback` | play | bet_loses | share_back | not_stated | Cashback over a period | partial return of lost sports bets ... each week |
| vbet.com | 7% WEEKLY CASHBACK LIVE CASINO | `cashback` | play | not_stated | share_back | not_stated | Cashback over a period | Get 7% back for playing Live Casino ... 7 days |
| vbet.com | 15% DAILY CASHBACK | `cashback` | not_stated | not_stated | share_back | not_stated | Cashback over a period | title only: '15% daily cashback' |
| totogaming.am | Էքսպրես Քեշբեք \| Բոնուս [Express Cashback \| Bonus] | `other` | accumulator | not_stated | share_back | not_stated | Cashback over a period | title: 'express cashback ... choose bonus or cashback' |
| totogaming.am | ԲՈՆՈՒՍ ԴԵՊՈԶԻՏԻՑ [Bonus from deposit] (item page) | `welcome_bonus` | deposit | any_result | deposit_match | bonus | Deposit match | first deposit ... BONUS 100% ... second 120% |
| vbet.com | 100% CASINO WELCOME BONUS UP TO €250 | `welcome_bonus` | deposit | any_result | deposit_match | bonus | Deposit match | 100% Casino Welcome Bonus of up to €250 |
| meccabingo.com | Welcome Offer: 50 Free Spins | `free_spins` | deposit | any_result | reward | free_spins | Reward for a deposit | make your first deposit and get ... 50 Free Spins |
| vbet.com | 20 + 1 SPINS | `free_spins` | not_stated | not_stated | reward | free_spins | Not enough information | title only: '20 + 1 spins' |
| totogaming.am | Սպորտային բոնուս [Sports bonus] 5,000 free bet | `no_deposit_bonus` | registration | any_result | reward | free_bet | Reward for signing up | 5,000 AMD free bet in sports |
| stake.com | Stake's Daily Races | `leaderboard` | play | rank | reward | cash | Ranked competition | every bet you place, you climb ... top racers earn prizes |
| meccabingo.com | Lucky Rush | `leaderboard` | play | rank | reward | cash | Ranked competition | Earn points based on top 25 scores ... £5M prize pool |
| stake.com | Jacked Poker Series | `tournament` | play | rank | reward | cash | Ranked competition | 198 tournaments ... $2,000,000 guaranteed |
| vbet.com | MONTHLY DICE \| FREEROLL & BUY-IN | `tournament` | play | rank | reward | cash | Ranked competition | freeroll and buy-in tournaments every day |
| totogaming.am | ՍԼՈԹ ՄՐՑԱՇԱՐ [Slot tournament] | `tournament` | play | rank | not_stated | not_stated | Ranked competition | title: 'slot tournament' |
| adjarabet.am | Big League: Weekly Leaderboard | `leaderboard` | play | rank | reward | cash | Ranked competition | More rockets = higher position. Top 20 ... win money |
| meccabingo.com | Drops & Wins: drops | `prize_drops` | play | random_in_play | reward | cash | Random prizes during play | Random Weekly Wheel Drops |
| vbet.am | «ԽԱՂԱՏՈՆ» [Khaghaton] random wins promotion | `prize_drops` | not_stated | random_in_play | reward | not_stated | Random prizes during play | title: 'random wins promotion' |
| vbet.com | €6,000,000 PLAY PARADE Random Prize Drops | `prize_drops` | play | random_in_play | reward | not_stated | Random prizes during play | title: 'random prize drops' |
| meccabingo.com | Kong's Barrel Blast | `mystery_reward` | free_entry | random_pick | reward | mixed | Instant random reward (wheel, box, pick) | 1 free pick daily ... win cash, Free Spins |
| adjarabet.am | Big League: daily wheel | `mystery_reward` | not_stated | random_pick | reward | not_stated | Instant random reward (wheel, box, pick) | 2 free tries every day (Super Wheel ...) |
| vbet.am | «ՓԱՈւԵՐՖՈւԼԼ ԱՆԻՎ» [Powerful Wheel] | `other` | not_stated | random_pick | reward | not_stated | Instant random reward (wheel, box, pick) | title only: 'wheel' |
| vbet.am | «ՍՓԻՆ ԳԻՖԹՍ» random wins wheel | `free_spins` | not_stated | random_pick | reward | free_spins | Instant random reward (wheel, box, pick) | title: 'spin gifts' + 'random wins wheel' |
| meccabingo.com | Black Friday Prize Draw | `prize_draw` | play | draw | reward | prize | Prize draw | stake £10 ... to grant one prize draw entry |
| adjarabet.am | Big League: weekly Bonus Draw | `prize_draw` | play | draw | reward | prize | Prize draw | iPhone 18 Pro ... in the weekly Bonus Draws |
| vbet.com | MERCEDES-BENZ ... IN MAGIC BOX | `other` | not_stated | not_stated | reward | prize | Not enough information | title only: prizes 'in Magic Box' |
| meccabingo.com | £10K Free Power Hour | `bingo_room_promo` | free_entry | not_stated | reward | cash | Free-entry games with prizes | play 10 completely free bingo games ... cash prizes |
| vbet.com | REFER-A-FRIEND BONUS | `refer_a_friend` | referral | not_stated | reward | bonus | Refer a friend | title: 'refer-a-friend bonus' |
