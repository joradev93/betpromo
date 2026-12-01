import type { Flag } from '@betpromo/compliance';
import { OWN_JURISDICTION, RuleCitation } from '@/components/compliance/citation.tsx';
import { plainDetail } from '@/components/compliance/plain-detail.ts';
import { Badge } from '@/components/ui/badge.tsx';

/** A jurisdiction as the screen names it: the operator's own rules read "Your rule". */
export const jurisdictionText = (jurisdiction: string): string =>
  jurisdiction === OWN_JURISDICTION ? 'Your rule' : jurisdiction;

/**
 * One flag: a breach of one cited rule (CLAUDE.md rule 1). Severity is written out, never only
 * a colour. The rule id, jurisdiction and the rule's citation always show: its policy document
 * and link, or, for an own rule written in no document, who saved it last and when. The detail
 * is in plain words: field labels, never field keys (`plainDetail`).
 */
export function FlagCard({ flag }: { readonly flag: Flag }) {
  return (
    <article
      data-flag-card
      data-rule-id={flag.rule_id}
      className="grid gap-2 rounded-md bg-surface shadow-card p-4 text-sm"
    >
      <div className="flex items-center gap-2">
        <Badge variant={flag.severity === 'hard' ? 'danger' : 'warning'}>
          {flag.severity === 'hard' ? 'Hard' : 'Soft'}
        </Badge>
        <Badge>{jurisdictionText(flag.jurisdiction)}</Badge>
      </div>
      <p className="text-secondary">{plainDetail(flag)}</p>
      {flag.evidence !== undefined ? (
        <blockquote className="border-l-2 border-subtle pl-3 text-xs text-tertiary">
          {flag.evidence}
        </blockquote>
      ) : null}
      <p className="text-xs text-tertiary">
        <span className="font-mono">{flag.rule_id}</span>
        <RuleCitation rule={flag} idShown prefix=" · " />
        {flag.citation.effective_from !== undefined
          ? ` · in force ${flag.citation.effective_from}`
          : null}
      </p>
    </article>
  );
}
