/**
 * The drafted terms text of a generated promotion. A generated promotion has no source page, so
 * its `raw_text` is its terms, rendered deterministically from its fields, and every logic answer's
 * evidence is a fixed phrase of that text. The text follows the fields, never the other way: after
 * every patch the text is rendered again from the patched fields (design doc, Part 2).
 */
import { fieldLabel, valueText } from '@betpromo/alert/format';
import type { LogicQuestion, LogicValue, ParsedPromotion, Vertical } from '@betpromo/domain';
import { COMPONENT_FIELD_NAMES, LOGIC_QUESTION_NAMES, parsePromotion } from '@betpromo/domain';

/** One phrase per logic answer: what the drafted terms say, and the answer's evidence. */
export const LOGIC_PHRASE: { readonly [Q in LogicQuestion]: Record<LogicValue<Q>, string> } = {
  attaches_to: {
    single_bet: 'place a qualifying single bet',
    accumulator: 'place a qualifying accumulator',
    any_bet: 'place any qualifying bet',
    bet_builder: 'place a qualifying bet builder',
    selection: 'back the featured selection',
    customer_bet: 'apply it to a bet of your choice',
    deposit: 'make a qualifying deposit',
    play: 'play qualifying games',
    registration: 'sign up for a new account',
    referral: 'refer a friend who signs up',
    free_entry: 'join for free',
  },
  earned_when: {
    any_result: 'whatever the result',
    bet_wins: 'if your bet wins',
    bet_loses: 'if your bet loses',
    match_event: 'if the named match event happens',
    rank: 'by finishing high on the leaderboard',
    random_in_play: 'at random while you play',
    random_pick: 'by a random pick',
    draw: 'through a prize draw',
    tasks: 'by completing the set tasks',
    level: 'as you reach higher levels',
  },
  effect: {
    better_odds: 'to get better odds',
    extra_winnings: 'to get extra winnings',
    paid_as_winner: 'to be paid out as a winner',
    stake_back: 'to get your stake back',
    share_back: 'to get a share of it back',
    deposit_match: 'to have your deposit matched',
    reward: 'to receive a reward',
  },
  reward_form: {
    cash: 'paid in cash',
    bonus: 'paid as bonus funds',
    free_bet: 'paid as a free bet',
    free_spins: 'paid as free spins',
    tickets: 'paid as tickets',
    prize: 'paid as a prize',
    points: 'paid as points',
    mixed: 'paid as a mix of rewards',
  },
};

export const VERTICAL_LABEL: Readonly<Record<Vertical, string>> = {
  sports: 'Sports',
  casino: 'Casino',
  live_casino: 'Live casino',
  poker: 'Poker',
  bingo: 'Bingo',
  virtuals: 'Virtuals',
  multi: 'Multi-product',
};

/** A component before rendering: logic answers as values only, evidence comes from the text. */
export interface DraftComponent {
  readonly vertical: Vertical;
  readonly logic: { readonly [Q in LogicQuestion]?: LogicValue<Q> };
  readonly [field: string]: unknown;
}

/** A promotion before rendering: no raw_text, no evidence, no derived verticals. */
export interface Draft {
  readonly name: string;
  readonly components: readonly DraftComponent[];
  readonly [field: string]: unknown;
}

/** Promotion-level fields in the order the terms state them. */
const PROMOTION_FIELDS = [
  'min_deposit',
  'new_customers_only',
  'country_restrictions',
  'starts_on',
  'ends_on',
  'terms_url',
] as const;

function logicSentence(
  logic: DraftComponent['logic'],
  remove: readonly string[],
): string | undefined {
  const parts = LOGIC_QUESTION_NAMES.flatMap((q) => {
    const value = logic[q];
    if (value === undefined) return [];
    return [phraseText(q, value, remove)];
  });
  if (parts.length === 0) return undefined;
  // "make a qualifying deposit to receive a reward, paid as free spins"
  const form = logic.reward_form === undefined ? undefined : parts.pop();
  return form === undefined ? parts.join(' ') : [parts.join(' '), form].filter(Boolean).join(', ');
}

function valueLine(field: string, value: unknown, currency: string | undefined): string {
  if (typeof value === 'boolean') {
    if (field === 'new_customers_only') {
      return value ? 'New customers only.' : 'Open to new and existing customers.';
    }
    return `${fieldLabel(field)}: ${value ? 'yes' : 'no'}.`;
  }
  return `${fieldLabel(field)}: ${valueText(field, value, currency)}.`;
}

/**
 * The terms text of a draft: name, one block per component, then the promotion-level terms.
 * `remove`: words a PROHIBITED_PHRASE repair takes out of the generator's own prose — the logic
 * phrases, where the phrase still states its answer without them (`phraseText`). Field labels,
 * values and the product labels are never changed: a word there stays, and the check flags it.
 * The name is rendered as given (`finalize` takes the words out of it).
 */
export function renderTerms(draft: Draft, remove: readonly string[] = []): string {
  const currency = typeof draft['currency'] === 'string' ? draft['currency'] : undefined;
  const many = draft.components.length > 1;
  const lines: string[] = [draft.name];
  draft.components.forEach((component, i) => {
    const label = VERTICAL_LABEL[component.vertical];
    const head = many ? `Part ${String(i + 1)} (${label})` : label;
    const sentence = logicSentence(component.logic, remove);
    lines.push(sentence === undefined ? `${head}:` : `${head}: ${sentence}.`);
    // Catalogue order, never key order: the same fields always render the same text.
    for (const field of [...COMPONENT_FIELD_NAMES, 'levels']) {
      const value = component[field];
      if (value !== undefined) lines.push(valueLine(field, value, currency));
    }
  });
  for (const field of PROMOTION_FIELDS) {
    const value = draft[field];
    if (value !== undefined) lines.push(valueLine(field, value, currency));
  }
  return lines.join('\n');
}

/** A letter, digit, underscore or hyphen: a word never ends inside a hyphenated compound. */
const WORD = '[\\p{L}\\p{N}_-]';
const isWordChar = (ch: string | undefined): boolean =>
  ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);

/**
 * A word or phrase as a whole-word, case-insensitive, Unicode-aware pattern. A hyphenated
 * compound is one word: "free" does not match inside "Wager-free".
 */
function literal(word: string): RegExp {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = isWordChar(word[0]) ? `(?<!${WORD})` : '';
  const end = isWordChar(word[word.length - 1]) ? `(?!${WORD})` : '';
  return new RegExp(`${start}${escaped}${end}`, 'giu');
}

/** True when `text` holds `word` as a whole word (as `scrub` would take it out). */
export function containsWord(text: string, word: string): boolean {
  return literal(word).test(text);
}

/** Spacing and punctuation put right after words were taken out of a line. */
const tidy = (line: string): string =>
  line
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([.,;:!?)])/g, '$1')
    .replace(/([(])\s+/g, '$1')
    .replace(/([,;:])(?=[,;:.])/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[\s,;:.·-]+/u, '')
    .trim();

/**
 * The text with every one of `words` taken out (whole words, any case), each changed line tidied.
 * Lines left with no letter or digit are dropped. Unchanged lines are kept exactly as they were.
 * Use it only on prose the generator wrote, never on a line that states a value.
 */
export function scrub(text: string, words: readonly string[]): string {
  if (words.length === 0) return text;
  const patterns = words.map(literal);
  return text
    .split('\n')
    .flatMap((line) => {
      const out = patterns.reduce((l, p) => l.replace(p, ''), line);
      if (out === line) return [line];
      let tidied = tidy(out);
      // A line that began with a capital still does ("Free spins offer" → "Spins offer").
      const first = tidied.charAt(0);
      if (/^\p{Lu}/u.test(line) && first !== first.toUpperCase()) {
        tidied = `${first.toUpperCase()}${tidied.slice(1)}`;
      }
      return /[\p{L}\p{N}]/u.test(tidied) ? [tidied] : [];
    })
    .join('\n');
}

/** Two words share a stem: the same first three or four letters ("matched" and "match"). */
const sameStem = (a: string, b: string): boolean => {
  const n = Math.min(4, a.length, b.length);
  return n >= 3 && a.slice(0, n) === b.slice(0, n);
};

const wordsOf = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * A logic answer's phrase with `remove` taken out, when what is left still names the answer (a
 * word sharing a stem with one of the answer's words: "paid as free spins" → "paid as spins"
 * still says spins). Otherwise the phrase as it is: an evidence phrase must state its answer
 * (CLAUDE.md rule 4), so the word stays and the check flags it.
 */
export function phraseText(q: string, value: string, remove: readonly string[]): string {
  const phrase = (LOGIC_PHRASE[q as LogicQuestion] as Record<string, string>)[value] ?? '';
  const scrubbed = scrub(phrase, remove);
  if (scrubbed === phrase) return phrase;
  const answer = value.split('_');
  const names = (text: string) => wordsOf(text).some((w) => answer.some((a) => sameStem(w, a)));
  return scrubbed.trim() !== '' && names(scrubbed) ? scrubbed : phrase;
}

export interface FinalizeOptions {
  /**
   * Words to take out of the generator's own prose (a PROHIBITED_PHRASE repair): the name and the
   * logic phrases, never a field label, a value or a product label (`renderTerms`). Each logic
   * answer's evidence is its phrase as the text says it.
   */
  readonly remove?: readonly string[];
}

/**
 * Renders the terms, quotes each logic answer's phrase as its evidence, and validates. A name
 * that removing the words would empty is kept as it is. Throws when the result fails the schema.
 */
export function finalize(draft: Draft, options: FinalizeOptions = {}): ParsedPromotion {
  const remove = options.remove ?? [];
  const scrubbed = scrub(draft.name, remove);
  const name = scrubbed.trim() === '' ? draft.name : scrubbed;
  const components = draft.components.map((component) => ({
    ...component,
    logic: Object.fromEntries(
      Object.entries(component.logic).map(([q, value]) => [
        q,
        { value, evidence: phraseText(q, value, remove) },
      ]),
    ),
  }));
  const named = { ...draft, name };
  return parsePromotion({ ...named, components, raw_text: renderTerms(named, remove) });
}

/** A promotion back to its draft: raw_text, evidence and derived verticals dropped. */
export function toDraft(promotion: ParsedPromotion): Draft {
  const rest: Record<string, unknown> = { ...promotion };
  delete rest['raw_text'];
  delete rest['verticals'];
  return {
    ...rest,
    name: promotion.name,
    components: promotion.components.map((component) => ({
      ...component,
      logic: Object.fromEntries(
        Object.entries(component.logic).map(([q, answer]) => [q, answer.value]),
      ),
    })),
  };
}
