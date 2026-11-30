/** Competitor input to a stored URL and a normalised domain (spec §5.2, step 3). */

export type CompetitorParse =
  { ok: true; url: string; domain: string } | { ok: false; message: string };

export function normaliseCompetitor(raw: string): CompetitorParse {
  const text = raw.trim();
  if (text === '') return { ok: false, message: 'Enter a website address.' };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, message: 'This is not a website address.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, message: 'Use an http or https address.' };
  }
  const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) {
    return { ok: false, message: 'This is not a website address.' };
  }
  return { ok: true, url: withScheme, domain };
}
