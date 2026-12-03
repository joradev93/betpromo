# User test 6 - Misho (Head of CRM and Promotions) - "Money (estimate)" and "What if"

Date: 2026-12-03. Build at http://localhost:3100, operator VBET, competitor totogaming.am, AMD.
Scope: the new money layer only. No chat messages sent, nothing generated, exported, applied or saved.

## 1. Verdict

This is the first time the product tells me what an offer *costs*, not only that it exists. I could make a real decision from it: on the free-spins line, the table shows my draft's 100 spins look 43% bigger than totogaming's 70 spins (9,000 vs 6,300 AMD), but the same 6,300 AMD max win caps both. So the extra 30 spins buy me a bigger banner for very little extra cost. That is exactly the kind of insight I pay for.
But I would not show these numbers to my CFO yet. At x35 wagering the calculator says "no cost to you on average", and x35 is a normal market term. The tournament block only repeats the prize pool, and several numbers are wrong because the parser missed terms that are on the page ("wagering not stated" when the page says x3 / x5).
I would keep paying if the high-wagering result and the input data are fixed. As it is now, I would use it for quick, rough side-by-side checks, but not for a budget.

## 2. Scores (1-5)

| Area | Score | Why |
|---|---|---|
| First impression of the money block | 4 | It is short, sits at the same place on every card, and the word "estimate" is in the title |
| Finding things | 4 | Money block on every card, Money section at the bottom of "Compare all", What if under the draft. All found without help |
| Understanding the numbers | 3 | "Headline" and "Value per player (your cost)" are clear. "Break-even wagering" is not. The max-win cap is used but not shown |
| Trust in the numbers | 2 | My hand checks match the formula exactly. But the model says x35 wagering is free, and some inputs are wrong |
| What if panel | 4 | Fast, safe, Reset works, and the draft never changed. Some inputs do nothing on some offer types |
| Usefulness for a decision | 3 | Good for free spins and deposit bonus. Close to zero for tournaments and cashback |
| Overall | 3 | The right feature. It needs one model fix and better input data |

## 3. Spot checks by hand

| Where | Inputs | My calculation | Shown | OK? |
|---|---|---|---|---|
| totogaming.am, signup, 70 FS (competitor tab and Compare all) | 70 x 90 AMD, x3, RTP 94-97% | 6,300 x 0.94 x (1 - 3 x 0.06) = 4,856; 6,300 x 0.97 x (1 - 3 x 0.03) = 5,561 | 4,856 - 5,561 AMD | yes |
| Your draft, 100 FS, max win 6,300 | 100 x 90, x3 | 6,937 - 7,944 before cap, so capped at 6,300 | 6,300 AMD | the formula is right, but see problem 3 |
| What if: max win 50,000, RTP 96% exact | 100 x 90, x3 | 9,000 x 0.96 x 0.88 = 7,603 | 7,603 AMD, "For 1,000 players: 7,603,200 AMD" | yes |
| Deposit offer, level 3, draft | 150% of 10,000 = 15,000 bonus, x3 | 15,000 x 0.82 = 12,300; x 0.91 = 13,650 | 12,300 - 13,650 AMD | yes |
| Deposit offer, level 3, totogaming | 15,000 bonus, x5 | 15,000 x 0.70 = 10,500; x 0.85 = 12,750 | 10,500 - 12,750 AMD | yes |
| Break-even wagering | house edge 3-6% | 1/0.06 = 17x; 1/0.03 = 33x | 17x - 33x | yes, but see problem 1 |

The arithmetic is correct every time. My problems are with the model and with the inputs, not with the calculation.

**Are the numbers believable for Armenia?** For free spins and deposit bonuses at low wagering (x3 / x5, which is normal for the Armenian market), yes. The ranges look like the numbers my finance team would give me. For the tournaments they do not tell me anything new (see problem 5).

## 4. Problems, most important first

### 1. At high wagering the calculator says the offer is free - MAJOR
- **Where:** "Your draft" tab, Reward for signing up · free spins, What if panel. I set "1. Wagering requirement" to 35 and RTP to exact 96%.
- **What happened:** "Value per player (your cost)" changed to "no cost to you on average", and the total line showed "For 1,000 players: 0.00 AMD".
- **Expected:** a small but positive cost. With x35, most players lose the bonus before they finish wagering. But the players who get a big win early still cash out up to the max win. That cost is never zero. The footnote "Simple model: ignores busting, volatility and max-bet rules" is honest, but busting is the main thing that decides cost at high wagering.
- **Why it matters:** x35 is a normal term on European-style offers. A junior promo manager will read "no cost to you" and put x35 on everything. Also, 0 is a claim. Your own rule is "a dash is the truth" when you do not know.
- **Suggestion:** above about 15x, show "small, not modelled (players usually bust before finishing)" or a dash, not "no cost". Or add a simple busting model. Never show 0.00.

### 2. Missing terms on the competitor's page make the money wrong - MAJOR
- **Where:** totogaming.am tab, signup line, Money (estimate):
  - Component 3 (the "three in one" package): "Value per player (your cost): up to 6,300 AMD (wagering not stated)". The source text on the same card says x3 for slots and fast games, and x5 for live casino.
  - Component 2 (70 free bets on Maestro): "Not calculable: reward amount not stated". The card above it shows "Free bet amount 90 AMD". The number that is really missing is the *count* (70).
  - Compare all: totogaming "Days to use it: not stated". The source says 7 days.
  - The Live Casino package (6,300 AMD bonus, x5) does not appear as a component at all.
- **Why it matters:** "up to 6,300" makes the competitor look more expensive than it is. "Reward amount not stated" next to a visible amount makes me doubt the whole block.
- **Suggestion:** say exactly which input is missing ("number of free bets not stated"). If a term is in the source text but not extracted, that is an extraction problem. The money block should not hide it with "not stated".

### 3. The max-win cap is used but not explained, and the capped cost is shown as an exact number - MAJOR
- **Where:** "Your draft", signup free spins: "Headline 9,000 AMD", "Value per player (your cost) 6,300 AMD". There is no range, and nothing says why.
- **What happened:** I had to work it out myself. 100 spins give 6,937-7,944 AMD before the cap, and the 6,300 AMD max win cuts that down. When I raised max win to 50,000 in What if, the range came back.
- **Why it matters:** (a) This is the most useful fact on the page: "your 30 extra spins cost you almost nothing because of the max win". But the product does not say it. (b) 6,300 is the *upper limit* of the cost, not the expected cost, because many players win less than the cap. In Compare all, my draft (6,300) next to totogaming (4,856-5,561) makes my offer look 750-1,450 AMD more expensive per player. That is probably too much.
- **Suggestion:** when the cap is used, show "up to 6,300 AMD (capped by max win)". Add one line: "The max win limits this offer: extra spins add headline, not cost."

### 4. "Break-even wagering" is confusing and repeats on every card - MINOR (wording)
- **Where:** every Money block, for example "Break-even wagering 17x - 33x", on every component and on every deposit level.
- **What happened:** I did not know if it meant break-even for me or for the player. From my hand check it is the wagering at which the player's expected value is zero. It depends only on the RTP, so it is the same number everywhere: 17x - 33x on free spins, on all three deposit levels, on draft and competitor. It never helps me compare.
- **Suggestion:** rename it to something like "Wagering at which the bonus is worth 0 to the player". Show it once in the assumptions line, not on every row. Or remove it and keep problem 1 fixed instead.

### 5. Tournament money only restates the prize pool - MAJOR for this offer type
- **Where:** Ranked competition · cash, all tabs and Compare all: "Total cost 14,500,000 AMD" (mine), "30,000,000 AMD" (draft), "415,000,000 AMD" (totogaming), "Per paid place 300,000 / 830,000 AMD".
- **What happened:** "Total cost" is the prize pool, which I can already read three rows above. The periods are very different: mine runs 1 Feb - 31 Dec 2026, totogaming's runs 5 Oct - 14 Dec 2026. So the totals are not comparable. "Per paid place" sounds like every winner gets 830,000 AMD. Real leaderboards are top-heavy, so most places get far less.
- **Also:** the draft What if for this line shows "RTP" and "Players". I changed both and nothing moved. There is no "Places paid" input.
- **Also, a question:** a 415,000,000 AMD pool looks like a provider or network tournament. If the game studio funds it, it is not the operator's cost. The label "Total cost" assumes the operator pays.
- **Suggestion:** show the cost per week (or per month), and call the average "Average prize per paid place". Hide the RTP and Players inputs when they do not change anything. Add a field "who funds the pool (operator / provider / not stated)" if the source says it.

### 6. "Players" silently does nothing on the deposit offer - MINOR
- **Where:** Deposit offer · bonus, Your draft, What if, "Players" = 1000.
- **What happened:** no "For 1,000 players: ..." line appeared. On the free-spins line it does appear.
- **Expected:** a total, or a short note such as "Totals need to know how many players reach each level". Your levels are 1st / 2nd / 3rd deposit, so adding them up for every player would be wrong anyway. But silence makes me think the input is broken.
- **Suggestion:** show the total per level ("if all 1,000 players claim level 1: 700,000 - 850,000 AMD"), or explain why there is no total.

### 7. What if keeps showing old results while an input is empty or invalid - MINOR
- **Where:** What if, free spins line. I cleared "1. Free spins" and typed -5 in wagering.
- **What happened:** wagering showed "Enter a number of 0 or more" (good). Free spins, left empty, showed no message. The results still said "Headline 9,000 AMD" and a value for x3. So the numbers did not match the inputs on screen.
- **Suggestion:** when any input is empty or invalid, show a dash in the results, or "using the draft value 100".

### 8. Money block appears where it has nothing to say - MINOR
- **Where:** Cashback over a period · cash (my own offer): "Not calculable: cashback, cashback basis not stated", followed by "Simple model: ignores busting, volatility and max-bet rules."
- **What happened:** the wording "cashback, cashback basis" is awkward. The boilerplate footnote about busting means nothing for cashback or for tournaments. The card does not show the 12% from the source text either ("up to 12% cashback" is in the Armenian text).
- **Suggestion:** "Not calculable: the cashback % and what it is paid on (losses or stakes) are not stated". Show the footnote only when the model actually used wagering.

### 9. Choice packages are shown as separate values, with no "player picks one" - MINOR
- **Where:** totogaming.am signup bonus, Money (estimate), components 1-3, all "Choice group A".
- **What happened:** three values one under the other. Luckily there is no sum. But nothing says that the player picks one, so the real offer is worth "the best of these", about 4,856 - 6,300 AMD.
- **Suggestion:** for a choice group, show one line: "Player picks one: worth up to X".

### 10. Small layout and wording points - MINOR
- In What if, "For 1,000 players: ..." sits *above* the "WHAT IF (ESTIMATE)" heading and the per-player block it is calculated from. I expected it at the bottom.
- Compare all, deposit line: "700 - 850 AMD / 4,200 - 5,100 AMD / 12,300 - 13,650 AMD" in one cell is hard to read. The rows above show levels as separate rows, so the money should too.
- Compare all has no "difference" row. I had to subtract draft minus competitor myself. That difference is the number I want most.
- Exact RTP is a slider (90% - 99.5%). I cannot type 96.48% (Sweet Bonanza). A number box next to the slider would help.
- "Reset" also clears "Players". I would expect it to reset the offer terms only and keep my player count.
- The assumptions line says "RTP 94-97% (slots, typical)" even for the mixed package that includes a live casino part. Live blackjack has a much lower house edge. On that card the slot assumption is wrong.

## 5. Does "What if" feel safe?

Yes. The text "Try values here. To change the draft, ask in the chat." is clear. I changed spins, wagering, max win, RTP and players. The draft card above and its "Drafted terms" never changed. "Reset" restored 100 / 90 / 3 / 6,300 and the typical RTP range. The heading "WHAT IF (ESTIMATE)" makes it clear these are trial numbers. I would like one more thing: a small "differs from draft" mark on each changed input, so I can see what I am testing.

## 6. What worked well

- **The arithmetic is right.** All six hand checks matched to the dram.
- **Honest labels:** "(estimate)" in every title, the assumptions line under each block, "Not calculable: ..." in place of a fake number.
- **The draft vs competitor view** in Compare all tells a real story for free spins (headline vs cost) and deposits (my level 3 at x3 costs about 900 - 1,800 AMD more per player than their x5).
- **What if** is instant and needs no saving or confirming. Changing max win and seeing the range come back is exactly how I explain caps to my team.
- **Same place on every card** (my tab, competitor tab, draft tab), so I learn it once.
- **The warning on the tournament line**, "The promotions on this line are for different games. Compare their values with care.", is exactly right. My tournament is on backgammon tables, theirs is on slots.

## 7. What a promo manager would expect from this calculator (missing)

1. **Take-up rate.** "For 1,000 players" assumes all 1,000 claim and play. I plan with take-up (for example 30-60% for a signup offer).
2. **Typical deposit, not only the minimum deposit.** "Value at the minimum deposit" is the cheapest case. I need it at our average first deposit, and at the max bonus if there is one.
3. **Cost per new depositor / per FTD**, and the cost per week or month for time-limited offers and tournaments.
4. **Difference vs competitor** in one row: "+X AMD per player more generous / cheaper than totogaming.am".
5. **Game weighting and the real game's RTP.** The eligible game is known (Sweet Bonanza, Amazons' Battle). Using its RTP, or at least letting me choose "live casino / table games", would remove the biggest guess.
6. **Cashback calculator:** % x average net loss, with a cap.

## 8. Top 5 changes

1. Fix the high-wagering result: never "no cost" or 0.00. Show a dash or a busting-aware estimate (problem 1).
2. Show the max-win cap: "up to X (capped by max win)", plus a one-line insight when the cap makes extra spins almost free (problem 3).
3. Make "Not calculable" name the real missing input, and fix the extraction of terms that are in the source text (x3 / x5, 70 free bets, 7 days) (problem 2).
4. Add a "Difference vs competitor" row and a take-up % input to What if (sections 4.10 and 7).
5. Make tournament money useful: cost per week, "average prize", hide inputs that do nothing (problem 5).

## 9. Limits hit

- I did not ask the line chat "what does x35 really cost us?" or "why is my cost 6,300?". Both are the questions I wanted to ask, but chat messages cost money and were forbidden for this test.
- I did not use Export or Generate, and I did not apply any What if value to the draft. There is no "apply" button anyway, which is good.
- I did not open the competitor's live page to check the Live Casino package, because that would leave the product.
- I typed one URL by hand (`/compare/casino/cashback_period/cash`) as a shortcut and got a 404. That was my mistake, not a product finding. I then found the line through the Compare table. All other pages I reached by clicking.
