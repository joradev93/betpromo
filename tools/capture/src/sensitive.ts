/**
 * Flags data in a capture that should not be committed: session tokens and personal data.
 * Login-gated pages (G1 needs some) often embed the account's email, CSRF tokens and JWTs.
 *
 * Warn only. The tool never edits page.html: the human decides what to scrub, because a
 * silently altered page would no longer be the verbatim source raw_text is traced to.
 */

const JWT = /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const CSRF = /[\w-]*(?:csrf|xsrf)[\w-]*/gi;
const SECRET_PARAM = /token|session|sid|auth|key|code|sig|secret|pass/i;

const distinct = (xs: Iterable<string>): string[] => [...new Set(xs)];

/** Shows the start of a secret only, so the warning itself never leaks it. */
const preview = (s: string): string => `${s.slice(0, 10)}…`;

export function sensitiveDataWarnings(html: string, url: string): string[] {
  const warnings: string[] = [];

  const jwts = distinct(html.match(JWT) ?? []);
  if (jwts.length > 0) {
    warnings.push(`possible JWT session token (${jwts.length}): ${jwts.map(preview).join(', ')}`);
  }

  const emails = distinct(html.match(EMAIL) ?? []);
  if (emails.length > 0) {
    const shown = emails.slice(0, 5).join(', ');
    const more = emails.length > 5 ? ` and ${emails.length - 5} more` : '';
    warnings.push(`email addresses (${emails.length}): ${shown}${more}`);
  }

  const csrf = distinct((html.match(CSRF) ?? []).map((s) => s.toLowerCase()));
  if (csrf.length > 0) warnings.push(`CSRF token markers: ${csrf.join(', ')}`);

  const params = distinct(
    [...new URL(url).searchParams.keys()].filter((name) => SECRET_PARAM.test(name)),
  );
  if (params.length > 0)
    warnings.push(`URL parameters that may carry a secret: ${params.join(', ')}`);

  return warnings;
}
