/**
 * The words of the line page (S10h, spec `2026-12-02-line-page-design.md` §7.1). Plain user words
 * only: no field keys, no tech words.
 */
export const BACK = 'Compare';
export const LINE_NOT_FOUND = 'This line was not found.';
export const NOT_ON_COMPARE = 'This line is not on Compare now.';
export const COMPETITORS_CHANGED = 'Competitor offers on this line changed after your draft.';
export const TAB_YOU = 'You';
export const TAB_DRAFT = 'Your draft';
export const NO_OWN = 'You have no promotion on this line.';
export const NO_COMPETITOR_PROMOTION = 'No promotion of theirs on this line.';
export const DISCUSS_FIRST =
  'After you discuss a change in the chat, the assistant can create a draft for this line.';
export const NO_DRAFT_TITLE = 'No draft for this line yet.';
export const GENERATE = 'Generate';
export const CHAT_TITLE = 'Discuss this line';
export const CHAT_HINT =
  'Ask about your promotions and the competitors on this line, or what to improve. After you agree on a change, the assistant can create or change the draft.';

// Compare all promotions on the line (owner request, 2026-12-03)
export const COMPARE = 'Compare all';
export const COMPARE_TITLE = 'All promotions on this line';
export const COMPARE_SUB =
  'Every term side by side: your draft, your promotions and each competitor’s.';
export const COMPARE_TERM = 'Term';
export const COMPARE_VALUES = 'Values';
/** What an empty cell means. A draft does not set a term; a promotion does not state it. */
export const COMPARE_NOT_SET = 'Not set';
export const COMPARE_NOT_STATED = 'not stated';

/** "What if" on the draft tab (S10i step 3): tried values stay in the browser (decision 32). */
export const WHAT_IF_TITLE = 'What if';
export const WHAT_IF_SUB = 'Try values here. To change the draft, ask in the chat.';
export const WHAT_IF_RESULT = 'What if (estimate)';
export const WHAT_IF_PLAYERS = 'Players';
export const WHAT_IF_RTP = 'RTP';
export const CALCULATOR_CSV = 'Export CSV';
/** "Compare all": a term the promotions do not all state the same way. */
export const COMPARE_DIFFERS = 'differs';
/** What the neutral arrows mean (user test 7: the arrows did not say what they mean for me). */
export const arrowsLegend = (party: string): string =>
  `Arrows compare each value with ${party}: ↑ the player gets more, and it costs that operator more; ↓ the player gets less, and it costs less.`;
/** Later deposit levels in the calculator (user test 7): each its own deposit and share. */
export const levelDepositLabel = (i: number): string => `Level ${String(i + 1)} average deposit`;
export const levelReachLabel = (i: number): string =>
  `Level ${String(i + 1)} players who make it %`;
export const LEVEL_SAME_DEPOSIT = 'same as first';
export const LEVEL_EVERYONE = 'everyone';
export const LEVEL_DEPOSIT_INFO =
  'What players deposit on average at this deposit level. Empty: the same as the average first deposit.';
export const LEVEL_REACH_INFO =
  'The share of players who also make this deposit, in %. Example: 40 = 4 in 10 players who took the first bonus make this deposit too. Empty: everyone.';
/** Apply from the calculator (owner decision, 2026-12-03, amending decision 32). */
export const APPLY = 'Apply to draft';
export const APPLY_TITLE = 'Apply these values to your draft?';
export const APPLY_DESCRIPTION =
  'Your draft changes as if you asked in the chat. The change is saved in this line’s chat, the drafted terms are written again, and your compliance rules and your limits from Settings (like the highest bonus) are checked again. Competitor promotions do not change.';
export const APPLY_CONFIRM = 'Apply';
export const APPLY_CANCEL = 'Cancel';
export const APPLY_DONE = 'Applied the values from the calculator to the draft.';
export const APPLY_CHANGED =
  'Not applied: the draft changed since the calculator opened. Nothing changed. Open the calculator again.';
export const APPLY_FAILED = 'Could not apply the values. Nothing changed. Try again.';
export const CALCULATOR_CSV_NOT_SET = 'not set';
export const CALCULATOR_CSV_EVERYONE = 'everyone';
export const WHAT_IF_RTP_FROM = 'RTP from';
export const WHAT_IF_RTP_TO = 'RTP to';
export const WHAT_IF_RTP_INVALID =
  'Enter an RTP from 1 to 99.9%, the first number not above the second.';
/** The assumption fields' info tooltips (owner request, 2026-12-03). */
export const WHAT_IF_RTP_INFO =
  'Return to player: the share of stakes the games pay back on average. Preset to the typical range for these games (slots 94–97%, live casino 94–99.5%). Type your own range, or the same number twice for one exact RTP.';
export const WHAT_IF_DEPOSIT_INFO =
  'What a player deposits on average. Every deposit level is also priced at this deposit. Empty: each level is priced at its minimum deposit and at its full bonus.';
export const WHAT_IF_PLAYERS_INFO =
  'How many players you expect the offer to reach. Gives the total cost for that many players.';
export const WHAT_IF_TAKE_UP_INFO =
  'The share of those players who actually take the offer. Example: 1,000 players at 40% = 400 players priced. Empty: everyone takes it. Enter Players first.';
export const WHAT_IF_TAKE_UP_WAIT = 'Enter players first';
export const WHAT_IF_RESET = 'Reset';
export const WHAT_IF_INVALID = 'Enter a number of 0 or more';
export const WHAT_IF_EMPTY = 'Enter a number';
export const WHAT_IF_BLOCKED = 'Fill in the fields above to see the estimate.';
export const WHAT_IF_NO_TOTAL =
  'No total: the value per player is not modelled or not known here (for example wagering at break-even, or levels that different players take).';
export const WHAT_IF_TAKE_UP = 'Take-up % (empty: everyone)';
export const WHAT_IF_DEPOSIT = 'Average first deposit';
export const whatIfTotal = (players: number, takeUp?: number): string =>
  `For ${players.toLocaleString('en-US')} ${players === 1 ? 'player' : 'players'}${
    takeUp === undefined ? '' : ` at ${String(takeUp)}% take-up`
  }`;

/** The calculator drawer (owner request after user test 6, 2026-12-03). */
export const CALCULATOR = 'Calculator';
export const CALCULATOR_SUB =
  'Every promotion on this line priced under the same assumptions. Values you try change nothing until you apply them to your draft.';
export const CALCULATOR_SAME = 'Same assumptions for every offer';
export const CALCULATOR_DRAFT = 'Your draft: try values';
export const CALCULATOR_NO_DRAFT =
  'There is no draft on this line yet, so there is nothing to try. The table prices the promotions on the line.';
