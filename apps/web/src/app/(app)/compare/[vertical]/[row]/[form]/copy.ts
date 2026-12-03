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
