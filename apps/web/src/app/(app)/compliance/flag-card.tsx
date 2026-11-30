import type { Flag } from '@betpromo/compliance';
import { Badge } from '@/components/ui/badge.tsx';

/**
 * One flag: a breach of one cited rule (CLAUDE.md rule 1). Severity is written out, never only
 * a colour. The rule id, jurisdiction and a link to the rule's source always show.
 */
export function FlagCard({ flag }: { readonly flag: Flag }) {
  return (
    <article
      data-flag-card
      data-rule-id={flag.rule_id}
      className="grid gap-2 rounded-md border border-subtle bg-surface p-4 text-sm"
    >
      <div className="flex items-center gap-2">
        <Badge variant={flag.severity === 'hard' ? 'danger' : 'warning'}>
          {flag.severity === 'hard' ? 'Hard' : 'Soft'}
        </Badge>
        <Badge>{flag.jurisdiction}</Badge>
      </div>
      <p className="text-secondary">{flag.detail}</p>
      {flag.evidence !== undefined ? (
        <blockquote className="border-l-2 border-subtle pl-3 text-xs text-tertiary">
          {flag.evidence}
        </blockquote>
      ) : null}
      <p className="text-xs text-tertiary">
        <span className="font-mono">{flag.rule_id}</span>
        {' · '}
        <a
          href={flag.citation.url}
          target="_blank"
          rel="noreferrer"
          className="text-accent underline"
        >
          {flag.citation.document}
        </a>
        {flag.citation.effective_from !== undefined
          ? ` · in force ${flag.citation.effective_from}`
          : null}
      </p>
    </article>
  );
}
