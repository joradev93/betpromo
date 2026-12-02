/**
 * The model's reasoning summary in the operator's words (third user test, 2026-12-02): field keys
 * become their shared labels, tool names and system words become plain words. Display only; the
 * stored text is unchanged.
 */
import { FIELD_LABEL } from '@betpromo/alert/format';

const TOOLS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:a |an |the )?propose_change\b/g, 'a change'],
  [/\b(?:a |an |the )?check_change\b/g, 'a trial change'],
  [/\b(?:a |an |the )?create_draft\b/g, 'creating the draft'],
  [/\b(?:a |an |the )?draft_text\b/g, 'a text draft'],
  [/\b(?:a |an |the )?list_promotions\b/g, 'the list of promotions'],
  [/\b(?:a |an |the )?get_promotion\b/g, 'reading a promotion'],
];

const WORDS: readonly (readonly [RegExp, string | ((match: string) => string)])[] = [
  [/\bcomponent fields?\b/gi, 'values of the offer part'],
  [/\bcomponents?\b/gi, 'part of the offer'],
  [/\b(?:conservative|aggressive) stance\b/gi, (m: string) => `${m.split(' ')[0] ?? ''} approach`],
  [/\bstance\b/gi, 'approach'],
  [/\bpatch(?:es)?\b/gi, 'change'],
  [/\bref (?:own|competitor):\S+/gi, 'that promotion'],
  [/\b(?:own|competitor):[\w-]+/gi, 'that promotion'],
  [/\bfields?\b/gi, 'value'],
];

/** Longest keys first, so "max_stake_covered" is not read as "max_stake". */
const KEYS = Object.keys(FIELD_LABEL)
  .filter((k) => k.includes('_'))
  .sort((a, b) => b.length - a.length);

export function plainReasoning(text: string): string {
  let out = text;
  for (const [pattern, plain] of TOOLS) out = out.replace(pattern, plain);
  for (const key of KEYS) {
    out = out.replace(new RegExp(`\\b${key}\\b`, 'g'), FIELD_LABEL[key] ?? key);
  }
  for (const [pattern, plain] of WORDS) {
    out = typeof plain === 'string' ? out.replace(pattern, plain) : out.replace(pattern, plain);
  }
  return out;
}
