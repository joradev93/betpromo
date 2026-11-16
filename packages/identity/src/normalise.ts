/**
 * Name normalisation for the tier-2 signature (docs/promotion-identity.md): lowercase, strip
 * punctuation, strip all numbers and currency amounts. The amount changing is exactly what is
 * being detected, so it must not take part in identity.
 */

const CURRENCY = String.raw`(?:[£$€֏]|amd|eur|gbp|usd|դ)`;
/** Words that only introduce an amount ("up to £200"); removed together with it. Written after
 * NFKC, which turns the Armenian ligature "և" into "եւ". */
const LEADER = String.raw`(?:up\s*to|upto|jusqu['’\s]?(?:à|a)|до|մինչեւ)`;
const AMOUNT = new RegExp(
  String.raw`(?:${LEADER}\s*)?(?:${CURRENCY}\s*)?\d[\d.,\s]*(?:${CURRENCY}(?![\p{L}\p{M}]))?`,
  'gu',
);

export function normaliseName(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(AMOUNT, ' ')
    .replace(/\d/g, ' ')
    .replace(/[^\p{L}\p{M}]+/gu, ' ')
    .trim();
}

export function nameTokens(name: string): string[] {
  return normaliseName(name)
    .split(' ')
    .filter((t) => t !== '');
}
