/**
 * A rule's citation wherever a flag or a result shows its rule (design 2026-12-01 backlog, item 5;
 * owner decision 2026-12-01, "Own rules without a policy document"). With a policy document: its
 * name, linked when there is a link. An operator's own rule written in no document is its own
 * citation: "Your rule OWN-007, saved by <account> on <date>", from who last saved it and when,
 * and no link. Never an empty link and never "undefined". Server and client safe: no hooks, and it
 * does not load the compliance package.
 */
import { cn } from '@/lib/cn.ts';

/** The operator's own rules' jurisdiction: `INTERNAL` of the compliance package. */
export const OWN_JURISDICTION = 'internal';

/** What a citation needs from a result or a rule; every citation field may be absent. */
export interface CitedRule {
  readonly rule_id: string;
  readonly jurisdiction: string;
  readonly citation: {
    readonly document?: string | undefined;
    readonly url?: string | undefined;
    readonly verified_by?: string | undefined;
    readonly verified_on?: string | undefined;
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-01" → "1 Dec 2026", read as written (no time zone involved). */
function dayText(iso: string): string {
  const [y, m, d] = iso.split('-');
  const month = MONTHS[Number(m) - 1];
  if (y === undefined || d === undefined || month === undefined) return iso;
  return `${String(Number(d))} ${month} ${y}`;
}

const present = (s: string | undefined): s is string => s !== undefined && s.trim() !== '';

/** Only a web address is ever put in a link. */
export function webLink(url: string | undefined): string | undefined {
  if (!present(url)) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? url : undefined;
  } catch {
    return undefined;
  }
}

/** "saved by owner@acme.example on 1 Dec 2026", with only what is known; '' when nothing is. */
function savedLine(rule: CitedRule): string {
  const { verified_by: by, verified_on: on } = rule.citation;
  const saved = [
    ...(present(by) ? [`by ${by}`] : []),
    ...(present(on) ? [`on ${dayText(on)}`] : []),
  ];
  return saved.length === 0 ? '' : `saved ${saved.join(' ')}`;
}

/**
 * "Your rule OWN-007, saved by owner@acme.example on 1 Dec 2026". Every save of an own rule sets
 * who and when, so this names the last change, not the first one.
 */
export function ownRuleLine(rule: CitedRule): string {
  const saved = savedLine(rule);
  return saved === '' ? `Your rule ${rule.rule_id}` : `Your rule ${rule.rule_id}, ${saved}`;
}

/** The label of a link given without a document name. */
export const POLICY_LINK = 'Policy link';

const LINK_CLASS = 'text-accent-text underline';

function Link({ href, children }: { readonly href: string; readonly children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={LINK_CLASS}>
      {children}
    </a>
  );
}

/**
 * The citation as the screens show it, inline. `idShown`: the caller already shows the rule id
 * and "Your rule", so an own rule without a document shows only who saved it and when. `prefix`
 * (a separator) is rendered only when there is something to show.
 */
export function RuleCitation({
  rule,
  idShown = false,
  prefix,
  className,
}: {
  readonly rule: CitedRule;
  readonly idShown?: boolean;
  readonly prefix?: string;
  readonly className?: string;
}) {
  const { document } = rule.citation;
  const link = webLink(rule.citation.url);
  if (present(document)) {
    return (
      <>
        {prefix}
        <span className={cn('break-words', className)}>
          {link === undefined ? document : <Link href={link}>{document}</Link>}
        </span>
      </>
    );
  }
  const own =
    rule.jurisdiction !== OWN_JURISDICTION ? '' : idShown ? savedLine(rule) : ownRuleLine(rule);
  if (own === '' && link === undefined) return null;
  return (
    <>
      {prefix}
      <span className={cn('break-words', className)}>
        {own}
        {own !== '' && link !== undefined ? ' · ' : null}
        {link === undefined ? null : <Link href={link}>{POLICY_LINK}</Link>}
      </span>
    </>
  );
}
