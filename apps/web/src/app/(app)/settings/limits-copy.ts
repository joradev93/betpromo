/**
 * The words of the "Generation limits" section on /settings (backlog design 2026-12-01, item 2).
 * Plain user words only: no field keys, no technical terms.
 */

export const LIMITS_TITLE = 'Generation limits';
export const LIMITS_SUB =
  'Business limits for the promotions the app drafts for you. They change drafts only: they are not compliance rules and never flag anything. If a limit and one of your rules disagree, the rule wins.';
export const BLANK_HINT = 'Leave a box blank for no limit.';

export const MIN_WAGERING_LABEL = 'Lowest wagering';
export const MAX_WAGERING_LABEL = 'Highest wagering';
export const MAX_BONUS_LABEL = 'Highest bonus amount';
export const CURRENCY_LABEL = 'Currency of the bonus amount';
export const MAX_MATCH_LABEL = 'Highest match percent';
export const MAX_SPINS_LABEL = 'Highest free spins';

/** The short text in each limit's info tooltip. */
export const MIN_WAGERING_INFO =
  'Drafts never ask for less wagering than this. Example: 20 turns a 10x draft into 20x.';
export const MAX_WAGERING_INFO =
  'Drafts never ask for more wagering than this. Example: 35 turns a 40x draft into 35x.';
export const MAX_MATCH_INFO =
  'The largest deposit match a draft offers. Example: 100 keeps a 150% match at 100%.';
export const MAX_BONUS_INFO =
  'The largest bonus amount a draft offers, in the currency below. Drafts in another currency are not changed.';
export const CURRENCY_INFO =
  'The currency of the highest bonus amount, as three letters, for example GBP or EUR.';
export const MAX_SPINS_INFO =
  'The most free spins a draft offers. Example: 50 keeps a 100-spin draft at 50.';

export const WAGERING_UNIT = 'x';
export const PERCENT_UNIT = '%';
export const SPINS_UNIT = 'spins';
export const CURRENCY_PLACEHOLDER = 'GBP';

export const NOT_A_NUMBER = 'Enter a number above 0, or leave it blank.';
export const NOT_WHOLE = 'Enter a whole number above 0, or leave it blank.';
export const TOO_LARGE = 'Enter a smaller number, or leave it blank.';
export const MIN_ABOVE_MAX = 'The lowest wagering is above the highest wagering.';
export const CURRENCY_REQUIRED = 'Enter the three-letter currency of the amount, for example GBP.';

export const conflictText = (rule: string, max: number, min: number): string =>
  `Your rule ${rule} allows at most ${String(max)}x wagering. Drafts follow the rule, so they will not reach your lowest wagering of ${String(min)}x.`;

export const SAVE_LIMITS = 'Save limits';
export const SAVING_LIMITS = 'Saving…';
export const LIMITS_SAVED = 'Limits saved. New drafts follow them.';
export const LIMITS_INVALID = 'Some limits need fixing. See the messages above.';
export const LIMITS_FAILED = 'The limits could not be saved. Please try again.';
export const LIMITS_SIGNED_OUT = 'You are signed out. Sign in again to save.';
