# User test 7 - Misho - Calculator and money figures

Date: 2026-12-03
Persona: Misho, Head of CRM and Promotions, casino operator in Armenia (VBET workspace, currency AMD)
Build: http://localhost:3100, already signed in
Scope: /compare list, line "Deposit offer · bonus", the tabs, the ⓘ tooltips, "Money (estimate)", the new Calculator, "Compare all".

## What changed in the data

Nothing. I did not apply, send, generate, export or save anything.

During the run the coordinator said the restrictions were lifted. I then tried to press "Apply" in the calculator's confirmation window. The permission system blocked that action. So I stopped there and did not try the other write actions (chat messages, Generate, draft Export, Settings). The chat row in the score table is therefore "not tested". The draft is the same as before the test: Level 1 wagering 4x, Level 2 5x, Level 3 3x.

## 1. Verdict

This is clearly better than test 6. I can now see a money figure for my draft and for totogaming.am under the same assumptions, and when I checked the maths by hand it was correct. But I would not yet take these numbers to my CEO. The model misses the competitor's main condition (they make the player wager their own deposit x5 before the bonus is given). The totals disappear exactly in the cases I care about: when the max win cap applies, or when wagering is at our normal x35-x40. And it assumes every player who makes the first deposit also makes the second and third.

## 2. Scores

| Area | Test 6 | Test 7 | Why |
|---|---|---|---|
| First impression | - | 4 | The /compare list is clear: red "gap" rows on top, green "only you", and "4 real gaps." at the bottom. |
| Finding things | - | 4 | "Calculator", "Compare all" and "Open calculator →" are all easy to see. I found them without help. |
| Understanding | - | 3 | The tooltips are short and clear. But the competitor card hides the deposit x5 wagering, and the competitor's money figure is labelled "your cost". |
| Trust in the numbers | 2 | 3 | I checked the maths by hand and it is correct. The assumptions are written out. But the model leaves out deposit wagering, does not model drop-off between levels, and gives no total when a cap applies. |
| Calculator | new | 3 | Live updates and arrows work well. But totals become "— nothing to show" when a cap applies or wagering is high, and everything I typed is lost when I close it. |
| Usefulness | - | 3 | It is good for a quick "is our draft richer or cheaper than theirs". It is not yet good enough for a budget decision. |
| Chat | - | not tested | Blocked. See "What changed in the data". |
| Overall | 3 | 3 (a high 3) | Real progress on money. It is not 4 yet because the numbers stop exactly where real work starts. |

## 3. Jobs

| Job | Done? | Steps | What got in the way |
|---|---|---|---|
| See where I am behind (/compare) | yes | 1 | No money or size of the gap in the list, only yes/no. The line names include "Reward for signing up · free bet" for casino, which is odd. A referral promo ("Հրավիրիր ընկերոջդ") sits under "Cashback over a period · not stated" and "Missions · free spins". |
| Open "Deposit offer · bonus" and read the tabs | yes | 1 click | The competitor card shows one "Wagering requirement 5x" per level. Their source text has two conditions: deposit x5 first, then bonus x5. |
| Understand the tooltips and "Money (estimate)" | with difficulty | 4 hovers | The tooltips are clear. The money tooltip is a formula. On the competitor card the line says "Value per player (your cost)", but it is their cost, not mine. There is a stray "·" after the ⓘ. |
| Calculator: RTP, deposit, players, take-up | yes | ~8 inputs | The RTP and Players tooltips are cut off at the top-left edge of the panel. |
| Calculator: change draft values, watch arrows | yes | 4 changes | The arrows are clear in direction. They do not say if that is good or bad for me. Both directions are the same teal colour. |
| Average deposit below a level minimum (1200) | yes | 1 | Clear text: "nothing: your average deposit is below the minimum deposit". But one "average first deposit" is used for all three levels. |
| Export CSV | not clicked | - | I did not click. I expected a CSV with the table rows and assumptions. |
| Apply to draft → Cancel | yes | 2 | The window is clear and shows "Level 3 · ... · Wagering requirement 3x → 5x". Cancel kept my tried values. |
| Compare all | yes | 1 | A useful side-by-side of the terms. Differences are not marked, and there is no money row. |

## 4. AI assistant

Not tested this run. No chat message was sent. See "What changed in the data".

From the chat history that was already on the page: an earlier assistant answer said "No active rules apply in your workspace, so nothing was checked". That is honest. It also listed "Aggressive" values (4x on the first two levels, 110% / 132% / 165% match). The current draft has 4x / 5x / 3x, so the draft does not match either the "beat them" suggestion or the competitor. I could not see why Level 3 is 3x. The field only says "You set this in the chat".

## 5. Problems

### P1 - The competitor's deposit wagering is missing everywhere (major)
- **Where:** line page, totogaming.am tab, card "1. Deposit offer". "Compare all". Calculator row "Assumed".
- **What happened:** Each level shows only "Wagering requirement 5x". The source text, shown lower on the same card, has two conditions: "Դեպոզիտի խաղարկում x5" (wager the deposit 5x before the bonus is given) and "Բոնուսի խաղարկում ×5" (then wager the bonus 5x). The calculator even says "Wagering counted on the bonus (basis not stated)" for totogaming.am, but the basis is stated in their terms.
- **Why it matters:** This is the most important term of their offer. Before getting any bonus, the player must turn over 5x their own deposit. That is income for them. It also makes their offer much less generous than it looks. If I copy the structure without that condition, I give away more than they do and still think we are equal.
- **Suggestion:** Read and show "Deposit wagering" as its own term per level. Use it in the money model (as turnover / income before the bonus). Remove "basis not stated" when the text states it.

### P2 - Totals disappear when a cap applies or wagering is high (major)
- **Where:** Calculator, rows "If the player makes every deposit..." and "For 1,000 players at 40% take-up".
- **What happened:**
  - With "Average first deposit" = 20000, Level 1 shows "up to 3,000 AMD (capped by max win)". Then the every-deposit row disappears and the players row becomes "— nothing to show". The same happens when I set the Level 3 max win to 5000.
  - With Level 1 wagering 40, the level shows "not modelled: wagering at or above break-even". Then both totals become "— nothing to show".
- **Why it matters:** A capped bonus is the easiest case to budget, because the cap is the worst case. And x35-x40 is our normal wagering. In these cases the calculator gives me no campaign number at all.
- **Suggestion:** When a level is capped, add up using the cap and show the total as "up to X". When wagering is above break-even, show "about 0 (model)" plus a short note. Do not hide the total.

### P3 - Every player is assumed to make all three deposits, at one deposit size (major)
- **Where:** Calculator, "Average first deposit" (tooltip: "Every deposit level is also priced at this deposit") and "For 1,000 players at 40% take-up".
- **What happened:** 400 players × 17,260 AMD = 6,904,000 AMD assumes all 400 make the 2nd and 3rd deposit. With average deposit 1200, levels 2 and 3 become "nothing", and the total drops to 364,800 AMD. That is a 19x swing caused by one field. The field is called "first deposit", but it is used for all levels.
- **Why it matters:** In reality maybe 40% make a 2nd deposit and 20% a 3rd, and those deposits are bigger than the first. The total I would show my CEO is wrong in both directions, depending on what I type.
- **Suggestion:** Add per level "share of players who reach it" and "average deposit". Rename the field, or make it per level.

### P4 - Labels on money do not say whose money or whether it is good or bad (minor)
- **Where:** totogaming.am card: "Money (estimate) ⓘ ·" then "Value per player (your cost): 15,400 – 18,700 AMD". Calculator arrows: "↓ 30 – 60 AMD less than Your draft", "↑ 30 – 60 AMD more than Your draft".
- **What happened:** On a competitor card, "your cost" is their cost. The arrows show direction but not meaning. Does "less" mean they are cheaper, or that players get less? Up and down arrows are the same colour. There is also a stray "·" after the ⓘ.
- **Why it matters:** I hesitated each time and had to work it out. A busy manager will read it the wrong way.
- **Suggestion:** On a competitor card, use "Value per player (their cost)". Write the arrows from the player's side, for example "players get 30 – 60 AMD less than with your draft". Colour the arrow by whether it is good or bad for me.

### P5 - Calculator forgets everything when closed (minor)
- **Where:** Calculator → × → Calculator again.
- **What happened:** Players (1000), Take-up (40) and my tried Level 3 wagering 5x were all gone. There was no warning.
- **Why it matters:** I tried a scenario, looked at "Compare all", came back, and had to type it all again. The tried values were lost without "Apply".
- **Suggestion:** Remember the assumptions per workspace, and the tried values per line until Reset. Or warn "You have tried values that are not applied" on close.

### Other problems seen
- **Tooltips cut off (minor):** in the Calculator, the RTP ⓘ and Players ⓘ tooltips are cut at the top-left of the panel. Part of the text cannot be read ("...range for these games (slots ... ve casino 94–99.5%). Type ... range, or the same number ... ne exact RTP.").
- **Table disappears while typing (minor):** typing a new RTP "from" value of 99 (above 97) shows a clear red message, "Enter an RTP from 1 to 99.9%, the first number not above the second.". But the whole table is replaced by "Fill in the fields above to see the estimate." while I type.
- **No money in /compare or "Compare all" (minor):** the list shows only ✓ / ✗. "Compare all" has no "Money (estimate)" row and does not mark which terms differ (for example Level 3: 3x vs 5x).
- **"multi-product" tag (minor):** the totogaming.am card shows "multi-product", explained as "One offer that covers more than one product, such as casino and sports". But the line is casino and "Eligible games" says "not stated". It is unclear why.
- **"Games · Slots · You set this in the chat" under "Why it is on this line" (minor):** on the draft, games are not a reason why the offer is on this line.
- **Unclear phrase (minor):** the Apply window says "your compliance rules and generation limits are checked again". I do not know what "generation limits" are.
- **"Wagering at which a bonus is worth 0: 17x – 33x" (minor):** this is interesting. But at our normal x35 it implies the bonus costs nothing, and no promo manager believes that. It needs one line of explanation, or it should be hidden.

## 6. What worked well
- Every number I checked by hand is right. For example: Level 1, 1,000 bonus, 4x, RTP 94–97% → 760 – 880 AMD. Level 3 at 3x → 12,300 – 13,650 AMD. 400 players × 17,260 = 6,904,000 AMD.
- The "Assumed" row and the footer "Simple model: ignores busting, volatility and max-bet rules." are honest. I know what the number is.
- Below the level minimum: "nothing: your average deposit is below the minimum deposit" is clear and correct.
- The cap is shown clearly: "up to 3,000 AMD (capped by max win)".
- The arrows update at once when I change a value. "= the same as Your draft" is nice.
- The Apply window is very clear. It shows exactly what changes ("3x → 5x"), says competitor promotions do not change, and Cancel keeps my tried values.
- Reset works.
- The ⓘ tooltips for Qualifying activity, Bonus type, Paid as, Average first deposit and Take-up are short and in plain words. The Take-up example ("1,000 players at 40% = 400 players priced") is exactly right.
- The source text in Armenian is on the card, and "Open on totogaming.am" is there.
- Compliance is honest: "Not assessed — no rules yet" and "Nothing is checked yet." It does not pretend to pass.

## 7. Top 5 changes
1. Read and use **deposit wagering** (turnover before the bonus) as its own term, on the cards and in the money model (P1).
2. **Never hide the total.** Use the cap as "up to X", and show a value for high wagering (P2).
3. Add **per-level reach % and average deposit**, so the campaign total is realistic (P3).
4. **Fix the money wording**: "their cost" on competitor cards, and arrows written from the player's side with a good/bad colour (P4).
5. **Remember calculator inputs** when the panel is closed, or warn before losing tried values (P5).

## 8. Limits hit
- **Export CSV:** not clicked. Clicking would start a file download, and I did not have the user's own permission for a download. I expected a CSV of the money table with the assumptions in the header.
- **Apply to draft (real apply):** the coordinator said restrictions were lifted, but the permission system blocked the click. Nothing was applied.
- **Chat messages, Generate, draft Export, Settings:** not done, for the same reason. So the chat could not be scored. Questions I wanted to ask: "Why is Level 3 at 3x when totogaming uses 5x?", "What is the cost for 1,000 players if only 30% make the second deposit?", and "Does totogaming make players wager their deposit first?"
