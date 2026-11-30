/**
 * Licence names as the compliance ruleset knows them. The engine matches jurisdictions exactly,
 * so "ukgc" typed by hand must become "UKGC" or no UKGC rule would ever apply. Client-safe: the
 * wizard and the create validation both use it.
 */
export const KNOWN_LICENCES = ['UKGC', 'MGA'] as const;

/** Trims the name and maps a case-insensitive match of a known licence to its code. */
export function normaliseLicence(typed: string): string {
  const name = typed.trim();
  return KNOWN_LICENCES.find((known) => known.toLowerCase() === name.toLowerCase()) ?? name;
}
