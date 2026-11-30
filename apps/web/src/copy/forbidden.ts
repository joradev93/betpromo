/**
 * Timing promises the product does not keep (S10d spec §7). No onboarding, capture or sources
 * screen may show any of these phrases, in any letter case. Each pattern is word-bounded, so
 * "hours" does not match "hourslong" and "minutes" does not match "minutest".
 */
const PHRASES = [
  'daily',
  'every day',
  'overnight',
  'tonight',
  'every night',
  'within an hour',
  'in minutes',
  'minutes',
  'hours',
  'real-time',
  'instantly',
  'automatically every',
] as const;

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const FORBIDDEN_CLAIMS: readonly RegExp[] = PHRASES.map(
  (phrase) => new RegExp(`\\b${escape(phrase).replace(/ /g, '\\s+')}\\b`, 'i'),
);

/** The forbidden patterns that `text` matches; empty when the text is clean. */
export function forbiddenClaimsIn(text: string): RegExp[] {
  return FORBIDDEN_CLAIMS.filter((pattern) => pattern.test(text));
}
