/**
 * The honesty check for model text (S10g). The agent loop calls this on the reply, the reasoning
 * summary and the drafts, to find rule ids the model made up.
 *
 * A rule id has one of two shapes: `OWN-007` or `OWN-1000` (an operator's own rule), or two letter
 * segments and then three or more digits, such as `UKGC-BON-001`, `MGA-PPD-002` or `ACME-INT-001`.
 *
 * A money amount such as `GBP-500` or `EUR-100` has one letter segment and then digits. It has the
 * same dash-and-digits look, so it must not match. Otherwise the check would report a notice such as
 * "GBP-500 is not one of your rules", which is wrong and confusing. The second shape requires a
 * letter after the first dash, which rules out a currency code followed by an amount.
 */

/**
 * The shape of a rule id. Global, so it is only ever used through `matchAll`, never `exec`.
 * Money amounts (`GBP-500`) do not match: after the first dash there must be a letter, or the id
 * must start with `OWN`.
 */
const RULE_ID_SHAPE = /\b(?:OWN|[A-Z][A-Z0-9]*-[A-Z][A-Z0-9]*)-\d{3,}\b/g;

/**
 * The rule ids in `text` that are not in `known`. Each unknown id is listed once, in the order it
 * first appears. A rule id is never inferred from a name: only the text's own id-shaped tokens count.
 */
export function unknownRuleIds(text: string, known: ReadonlySet<string>): string[] {
  const unknown: string[] = [];
  for (const match of text.matchAll(RULE_ID_SHAPE)) {
    const id = match[0];
    if (!known.has(id) && !unknown.includes(id)) unknown.push(id);
  }
  return unknown;
}
