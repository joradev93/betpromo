/**
 * The words of the generate screens (design brief screens 15–17). Plain user words only: no field
 * keys, no technical terms. The chat says "AI answers" only where the operator must know whether
 * the assistant or the rule-based answers replied (spec S10g §7); it never names a vendor or model.
 */
import type {
  DraftKind,
  LimitKey,
  NoticeKind,
  Origin,
  Stance,
  StepCode,
} from '@betpromo/generation';

export const GENERATE_TITLE = 'Generate promotions';
export const GENERATE_SUB =
  'Counter-promotions built from your gaps, your products and your competitors’ values. Every value says where it came from.';
export const GENERATE_BUTTON = 'Generate promotions';
export const GENERATING = 'Generating…';

export const COUNT_LABEL = 'How many';
export const PRODUCTS_LABEL = 'Products';
export const STANCE_LABEL = 'Stance';
export const STANCE_TEXT: Readonly<Record<Stance, string>> = {
  conservative: 'Conservative',
  aggressive: 'Aggressive',
};
export const STANCE_HINT: Readonly<Record<Stance, string>> = {
  conservative: 'Each value is the middle of what your competitors offer.',
  aggressive:
    'Each value is at least 10% better for the player than your best competitor (at least one whole unit, so small values move by more).',
};
export const PRODUCTS_REQUIRED = 'Choose at least one product.';
export const GENERATE_FAILED = 'The promotions could not be generated. Try again.';
export const SIGNED_OUT = 'Your session has ended. Sign in again.';
export const NO_PROJECT = 'Set up your project first.';
export const NO_PRODUCTS = 'Choose your products in Settings first.';

export const EMPTY_TITLE = 'No promotions generated yet.';
export const EMPTY_TEXT =
  'Choose how many, which products and a stance, then press Generate promotions.';

/** First run: nothing to pitch against yet (spec stage 13, the no-website operator). */
export const NO_COMPETITOR_DATA =
  'No competitor promotions have been read yet, so there are no values to pitch against. Generate gives you a starter lineup for your products: the kind of offer only, with no values filled in. You set the values in the chat on each promotion.';
export const NO_OWN_PROMOTIONS =
  'You have no promotions of your own yet, so there are no gaps to fill. Generate proposes the offers most of your competitors run, with values taken from theirs.';

export const RESULT_TITLE = 'Generated promotions';
export const EARLIER_TITLE = 'Earlier batches';

export const COLUMNS = ['Promotion', 'Product', 'Comparison line', 'Key values', 'Compliance'];
export const NO_VALUES = 'No values set yet';

export const ORIGIN_TEXT = {
  gap: 'gap',
  common: 'common offer',
  starter: 'starter',
  chat: 'made in chat',
} as const;

export const coveredText = (n: number): string =>
  n === 0 ? '' : `${String(n)} ${n === 1 ? 'competitor offers' : 'competitors offer'} it`;

export const batchSettingsText = (
  count: number,
  promotions: number,
  products: string,
  stance: Stance,
): string =>
  `${String(promotions)} of ${String(count)} asked · ${products} · ${STANCE_TEXT[stance].toLowerCase()}`;

export const promotionsText = (n: number): string =>
  `${String(n)} ${n === 1 ? 'promotion' : 'promotions'}`;

// Compliance states (CLAUDE.md rule 7: what was not checked is never shown as passed)
export const NO_RULES_REASON = 'no rules yet';
export const NOT_CHECKED_REASON = 'not checked yet';
export const NOT_CHECKED_SUBJECT = 'This promotion';
export const NOT_CHECKED_TEXT = 'not checked yet against your current rules and licences';
export const breaksText = (n: number): string =>
  `Breaks ${String(n)} ${n === 1 ? 'rule' : 'rules'}`;
export const warningsText = (n: number): string =>
  `${String(n)} ${n === 1 ? 'warning' : 'warnings'}`;
export const clearText = (n: number): string =>
  `No breach of ${String(n)} ${n === 1 ? 'rule' : 'rules'} checked`;
export const NO_RULE_APPLIES = 'No rule applies';
/** "2 licences": put before "not assessed". */
export const licencesText = (n: number): string => (n === 1 ? 'licence' : 'licences');

// Single promotion (screen 16)
export const BACK = 'Generated promotions';
export const EXPORT = 'Export';
export const FIELDS_TITLE = 'The promotion';
export const PROMOTION_TERMS = 'Offer terms';
export const PART = (i: number): string => `Part ${String(i + 1)}`;
export const HOW_IT_WORKS = 'How it works';
export const VALUES = 'Values';
export const STARTER_NOTE =
  'No values are set: no competitor promotion is on a comparable line, so nothing was filled in. Set them in the chat, for example “max bonus 200”.';
/**
 * A draft of a line competitors cover that still has no value: the generator could take none of
 * their values (another currency, or values it cannot copy). Never the starter text: on such a
 * line a competitor promotion is there (second user test, 2026-12-02).
 */
export const NO_USABLE_VALUES_NOTE =
  'No values are set: none of the values the competitor promotions on this line state could be used for this draft. Set them in the chat, for example “max bonus 200”.';
/** The heading of one level of a part: "Level 2 · Second deposit". */
export const LEVEL = (i: number, condition: string): string =>
  `Level ${String(i + 1)} · ${condition}`;
/** A key term a draft does not set (second user test, 2026-12-02). */
export const NOT_SET = 'Not set';
export const DRAFTED_TERMS = 'Drafted terms';
/**
 * The generation limits in plain words: the same words as `LIMIT_LABEL` in packages/generation
 * (a unit test keeps them equal). Kept here because this file reaches the browser, and the
 * generation package does not.
 */
export const LIMIT_LABEL: Readonly<Record<LimitKey, string>> = {
  min_wagering: 'lowest wagering',
  max_wagering: 'highest wagering',
  max_bonus: 'highest bonus amount',
  max_match_percent: 'highest match percent',
  max_free_spins: 'highest free spins',
};
export const RULE_NOTES_TITLE = 'Your rules and limits';
export const RULE_NOTES_SUB =
  'What your compliance rules and generation limits changed in this draft, or could not change.';
export const LINE_BATCH = (line: string): string => `one line: ${line}`;
export const DRAFTED_TERMS_NOTE =
  'Written from the values above. When a value changes, this text is written again.';
export const ORIGIN_LINE = {
  gap: (n: number) => `Fills a gap: ${coveredText(n)} and you do not.`,
  common: (n: number) => `A common offer: ${coveredText(n)}.`,
  starter: () => 'A starter offer for your products: no competitor promotion to learn from.',
} as const;

/** Where a promotion came from, under its title: `ORIGIN_LINE`, or the chat and its base (S10h). */
export function originLine(origin: Origin): string {
  if (origin.kind !== 'chat') return ORIGIN_LINE[origin.kind](origin.covered_by);
  const base = origin.base;
  if (base === undefined || base.party === 'generator') return 'Made in the chat.';
  return base.party === 'own'
    ? `Made in the chat from your promotion ${base.promotion_name ?? ''}.`
    : `Made in the chat from ${base.label} · ${base.promotion_name ?? ''}.`;
}

export const COMPLIANCE_TITLE = 'Compliance';
export const COMPLIANCE_SUB =
  'Checked against your rules and the active rules of your licences, again after every change.';
export const NOTHING_CHECKED_TITLE = 'Nothing is checked yet.';
/**
 * Why nothing is checked. Without a licence there are no licence rules to wait for, so the text
 * must not say they are waiting for review (owner test, 2026-12-02).
 */
export const nothingCheckedText = (hasLicences: boolean): string =>
  hasLicences
    ? 'No rule is active: the rules for your licences are still waiting for review, and you have no rules of your own. Add your own rules and this promotion is checked against them at once.'
    : 'No rule is active: no licence is set for your project, and you have no rules of your own. Add your own rules and this promotion is checked against them at once.';
export const ADD_RULES = 'Add your own rules';
export const NO_BREACH = 'No breach';
export const DOES_NOT_APPLY = 'Does not apply';
export const NOT_APPLICABLE_REASON = {
  before_effective_date: 'not in force yet',
  verticals_out_of_scope: 'not for this product',
  exception_not_triggered: 'not needed',
} as const;
export const LICENCE_REASON = {
  rules_pending_review: 'rules pending review',
  no_ruleset: 'rules not yet covered',
} as const;
export const yourRule = 'Your rule';
export const changedLine = (ids: readonly string[]): string =>
  `Checked again after your change. Changed: ${ids.join(', ')}.`;
export const UNCHANGED_LINE = 'Checked again after your change. No result changed.';

// Chat (screen 16)
export const CHAT_TITLE = 'Discuss this promotion';
export const CHAT_SUB =
  'Ask for a change, ask why a value was chosen, see alternatives or draft the terms. A change goes into the values on the left and is checked again at once.';
export const CHAT_EMPTY = 'No messages yet. Try one of these:';
export const CHAT_EXAMPLES = ['Why this value?', 'Show alternatives', 'Draft the terms'] as const;
export const CHAT_PLACEHOLDER = 'Ask or request a change…';
export const CHAT_LABEL = 'Your message';
export const SEND = 'Send';
export const STOP = 'Stop';
export const SCROLL_DOWN = 'Show the newest message';
export const YOU = 'You';
export const ASSISTANT = 'Reply';
export const CHAT_FAILED = 'The message could not be sent. Try again.';
export const MESSAGE_TOO_LONG = 'The message is too long.';
export const PROMOTION_NOT_FOUND = 'This promotion was not found.';
/** A reply that broke off: the stored message is empty, or the stream reported a failure. */
export const REPLY_FAILED = 'The answer could not be finished. Ask again.';
export const REPLY_REFUSED = 'This could not be answered. Ask in another way.';
/** Under a reply the operator stopped: what is above it is all that was written. */
export const STOPPED = 'Stopped';

// The work behind one AI answer (spec S10g §6, §8)
export const WORKING = 'Working…';
export const WORKED_FOR = (seconds: number): string => `Worked for ${String(seconds)} s`;
/** The header of the steps of a stored answer whose duration is not known. */
export const STEPS = 'Steps';
export const SHOW_REASONING = 'Show reasoning';
export const HIDE_REASONING = 'Hide reasoning';
export const STEP_LABEL: Readonly<Record<StepCode, string>> = {
  read: 'Reading the offer and competitor promotions',
  think: 'Thinking',
  try_change: 'Trying a change',
  check: 'Checking the rules',
  saved: 'Change saved',
  refused: 'Change not saved',
  draft: 'Drafting text',
  look_up: 'Looking up your promotions',
  write: 'Writing the answer',
};
/** A `look_up` step that read one promotion in full: "Reading Spring offer". */
export const READING = 'Reading';
export const DRAFT_KIND: Readonly<Record<DraftKind, string>> = {
  headline: 'Headline',
  copy: 'Promotion copy',
  terms: 'Terms',
};
export const DRAFT_NOTE = "Draft text. Compliance checks the promotion's values, not this text.";
export const DRAFT_COPY_FAILED = 'Could not copy. Select the text and copy it.';
/** The spending limit a limit notice is about: its `detail` is `day` or `month`. */
const limitWords = (detail: string | undefined, day: string, month: string, other: string) =>
  detail === 'day' ? day : detail === 'month' ? month : other;
export const NOTICE_TEXT: Readonly<Record<NoticeKind, (detail?: string) => string>> = {
  limit_near: (period) =>
    `You have used most of ${limitWords(period, "today's", "this month's", 'your')} AI answers.`,
  limit_reached: (period) =>
    `AI answers are paused${limitWords(period, ' until tomorrow', ' until next month', '')}. Simple answers are on.`,
  limit_stopped: () => 'AI answers stopped: the spending limit was reached.',
  simple_mode: () => 'AI answers are off. Simple answers are on.',
  unknown_rule: (id) => `${id ?? 'A rule'} is not one of your rules.`,
  changed_meanwhile: () => 'Someone changed this promotion meanwhile, so one change was not saved.',
  cut_short: () => 'The answer was cut short. Ask again for the rest.',
  refused: () => REPLY_REFUSED,
  approval: (text) => text ?? '',
};

/** The confirmation card: the exact change, and the two answers it sends (owner, 2026-12-02). */
export const APPROVAL_TITLE = 'Confirm this change';
export const APPROVE = 'Apply';
export const DECLINE = 'Cancel';
/** What a button sends as the operator's message. Never the assistant's text (own-words check). */
export const APPROVE_MESSAGE = 'Apply.';
export const DECLINE_MESSAGE = 'Cancel. Do not change anything.';

// Export (screen 17, decision 33)
export const EXPORT_TITLE = 'Export';
export const EXPORT_SUB =
  'Nothing is published to a live platform. Take the values into your own systems.';
export const COPY_CONFIG = 'Copy config';
export const COPY_CONFIG_TEXT = 'The promotion as JSON, for your own promotion engine.';
export const COPY = 'Copy';
export const COPIED = 'Copied.';
export const COPY_FAILED = 'Could not copy. Use Download instead.';
export const DOWNLOAD = 'Download';
export const DOWNLOAD_TEXT = 'The same JSON as a file.';
/** The draft as a document (owner request after user test 8, 2026-12-03). */
export const PDF = 'PDF';
export const PDF_TEXT =
  'The terms as a document to share. The print window opens: choose "Save as PDF".';
export const PDF_ACTION = 'Save PDF';
export const JIRA = 'Open Jira ticket';
export const JIRA_TEXT = 'Create a ticket with the promotion attached.';
export const WEBHOOK = 'Send webhook';
export const WEBHOOK_TEXT = 'Send the promotion to an address you choose.';
