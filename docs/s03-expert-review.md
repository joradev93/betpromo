# S03 — questions for a gambling-promotions expert

S03 stopped on 2026-11-14 under the three-strikes rule (`AGENTS.md` rule 11, phase doc "Stop if"):
four full-corpus parser runs missed the frozen thresholds. The ground truth is AI-drafted
(`fixtures/PROVENANCE.md`), and most remaining disagreements are judgement calls where the
parser's answer is also defensible. A domain expert must settle them before the scores mean
anything. Each answer either confirms the ground truth or becomes a ground-truth correction
(approved by the owner, logged in `fixtures/PROVENANCE.md`, D8).

Parser answers below are from the Opus 5.5 run (`fixtures/parser-runs/acceptance/full/`).

## 1. Thin cards: `other` or a specific type?

The drafting rule: "Unclear mechanic → `other` with the wording." The parser types these cards
from their title or short teaser. Which reading is right?

| Fixture | Card | Ground truth | Parser |
|---|---|---|---|
| totogaming.am-2026-11-13 | Toto Լիգա ("play, collect points, get prizes") | `other` | `leaderboard` |
| stake.com-2026-11-13 | JAQKpot! Win up to $1,000,000! | `other` | `tournament` |
| vbet.am-2026-11-14 | «ՓԱՈւԵՐՖՈւԼԼ ԱՆԻՎ» ("Powerful Wheel") | `other` | `mystery_reward` |
| vbet.am-2026-11-14 | 20,000,000 ֏ Freebet / Predictor / Euro cups challenge | `other` | `event_promotion` |
| vbet.com-2026-11-13 | Increasing Blackjackpot from BetConstruct to live casino | `other` | `live_table_promo` |
| totogaming.am-2026-11-13 | Էքսպրես Քեշբեք \| Բոնուս ("Express cashback / bonus") | `other` | `cashback` + `acca_boost` |

Earlier Sonnet runs also typed these list cards (ground truth `other` in each):
"Կապիտան Սփին" ("Captain Spin") → `event_promotion`, "Բոնուս դեպոզիտից" ("Bonus from deposit")
→ `reload_bonus`, the Magic Box car draw → `prize_draw`.

## 2. Prize wheels

"Random wins wheel" (ՊԱՏԱՀԱԿԱՆ ՇԱՀՈՒՄՆԵՐԻ ԱՆԻՎ) parts are `other` in the ground truth; the parser
reads them as `mystery_reward` (a wheel whose reward is a range).

| Fixture | Promotion | Ground truth | Parser |
|---|---|---|---|
| vbet.am-2026-11-14 | «ՍՓԻՆ ԳԻՖԹՍ» random wins wheel | `free_spins` | `mystery_reward` |
| vbet.am-2026-11-14 | «ԱՇՆԱՆ ԼԵԳԵՆԴՆԵՐԸ» slot tournaments + wheel + daily wins | `tournament`, `other`, `other` | `tournament`, `mystery_reward`, `other` |
| vbet.am-2026-11-14 | «ԴՐՈՓՍ ԸՆԴ ՈՒԻՆՍ» daily tournaments + weekly wheel | `tournament`, `other` | `tournament`, `mystery_reward` |

## 3. "Freeroll & buy-in tournaments": one component or two?

| Fixture | Promotion | Ground truth | Parser |
|---|---|---|---|
| vbet.com-2026-11-13 | € 30,000 \| Monthly Dice \| Freeroll & buy-in tournaments | `tournament` | `freeroll` + `tournament` |
| vbet.am-2026-11-14 | 13,000,000 ֏ \| Monthly dice \| Freeroll and buy-in tournaments | `tournament` | `freeroll` + `tournament` |

Note: `freeroll` is a poker type in the taxonomy; these are dice tournaments.

## 4. "Drops & Wins": one component or two?

The ground truth is not consistent across sites:

| Fixture | Ground truth | Parser |
|---|---|---|
| meccabingo.com-2026-11-13 | `prize_drops` + `tournament` | `prize_drops` |
| vbet.com-2026-11-13 | `prize_drops` | `prize_drops` |
| vbet.am-2026-11-14 (endpoint) | one component per mechanic in the title | — |

## 5. Is it a promotion at all?

The parser listed these; the ground truth leaves them out (drafting rules: jackpot game categories
and land-based food or drink guarantees are not promotions; product features are not promotions).

| Fixture | Card | Parser |
|---|---|---|
| meccabingo.com-2026-11-13 | Premiere Jackpots | `bingo_room_promo` |
| meccabingo.com-2026-11-13 | Jackpot Session | `bingo_room_promo` |
| meccabingo.com-2026-11-13 | National Bingo Game | `bingo_room_promo` |
| meccabingo.com-2026-11-13 | Mecca Max Promise | `free_bingo_tickets` |
| vbet.am-2026-11-14 | EventBook / predictor game | `other` |
| vbet.com-2026-11-13 | 15% commission for your referrals (affiliate programme) | `refer_a_friend` |

The opposite case: the ground truth keeps "«ՍԱԲ-ՕՆ» / Sub-On, new feature" (vbet.am) as a
promotion (`other`); the parser left it out as a product feature.

## 6. Recurring field disagreements

These account for most of the field-accuracy gap and most "invented" fields:

- **`vertical`**: `multi` (no signal on the page) versus `casino` / `sports` read from the type or
  the game. Example: tournaments on vbet.am are `multi` in the ground truth, `casino` in the parser.
- **`prize_pool` from a headline amount**: "Stake's Daily Races" ($100,000) and "Jacked Poker
  Series" ($2,000,000) have it in the ground truth; Sonnet often left it out, Opus fills it. Both
  sometimes set it where the amount covers several components.
- **Length of text fields** (`trigger_condition`, `scoring_mechanic`, `format`, `selection`): the
  drafting rule says "exact phrases from the page" but not how much of the sentence. The ground
  truth usually keeps one clause; Opus often returns the whole sentence. An exact-match scorer
  counts both shorter and longer phrases as wrong.
- **`payout_form`**: the parser sets it when the reward form is named loosely ("bonus", "cash"),
  and omits it in other cases where the ground truth sets it.
- **`recurrence`**, **`settlement_period`**, **`mechanic`**, **`eligible_games`**: the parser fills
  these from teaser wording more often than the drafter did.
- **Component order**: the parser listed Big League's daily wheel first (the page describes it
  last). The scorer compares components by position, so one misplaced component makes every later
  component of that promotion count as wrong.

## What the owner decides after the review

- Which ground-truth answers change (one correction batch, D8).
- Whether the scorer should match components by type instead of by position (a change to how the
  frozen thresholds are measured — the owner's decision, like D11).
- Then one acceptance run with the chosen model.
