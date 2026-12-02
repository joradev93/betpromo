import type { ComplianceReport, Flag, RuleResult } from '@betpromo/compliance';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { RuleCitation } from '@/components/compliance/citation.tsx';
import { plainDetail } from '@/components/compliance/plain-detail.ts';
import { NotAssessedRow } from '@/components/honesty/not-assessed-row.tsx';
import { Button } from '@/components/ui/button.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import { cn } from '@/lib/cn.ts';
import { FlagCard, jurisdictionText } from '../../compliance/flag-card.tsx';
import { ComplianceCell } from '../compliance-cell.tsx';
import { complianceState } from '../compliance-state.ts';
import {
  ADD_RULES,
  COMPLIANCE_SUB,
  COMPLIANCE_TITLE,
  DOES_NOT_APPLY,
  LICENCE_REASON,
  nothingCheckedText,
  NOTHING_CHECKED_TITLE,
  NOT_APPLICABLE_REASON,
  NOT_CHECKED_SUBJECT,
  NOT_CHECKED_TEXT,
  NO_BREACH,
  UNCHANGED_LINE,
  changedLine,
} from '../copy.ts';

/** A rule's row, marked with its id and outcome; an outcome the last edit changed is set off. */
function RuleRow({
  result,
  changed,
  children,
}: {
  readonly result: RuleResult;
  readonly changed: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div
      data-rule-id={result.rule_id}
      data-outcome={result.outcome}
      {...(changed ? { 'data-changed': 'true' } : {})}
      className={cn(
        'border-l-2 transition-colors duration-150 ease-out',
        changed ? 'border-l-accent bg-elevated' : 'border-l-transparent',
      )}
    >
      {children}
    </div>
  );
}

function PlainRow({
  result,
  status,
  label,
}: {
  readonly result: RuleResult;
  readonly status: 'success' | 'neutral';
  readonly label: string;
}) {
  return (
    <div className="grid gap-1 border-b border-subtle px-4 py-3 text-sm">
      <div className="flex items-center gap-2">
        <StatusDot status={status} />
        <span className="font-mono text-xs text-secondary">{result.rule_id}</span>
        <span className="text-xs text-tertiary">{jurisdictionText(result.jurisdiction)}</span>
        <span className="ml-auto text-xs text-tertiary">{label}</span>
      </div>
      <p className="text-secondary">{result.text}</p>
      <RuleCitation rule={result} idShown className="text-xs text-tertiary" />
    </div>
  );
}

/**
 * One generated promotion's compliance result, rule by rule: the body of `CompliancePanel`, also
 * shown in the /compare draft drawer. Every breach is a flag card with its rule id and citation; a
 * rule checked without a breach says so in words; a rule not assessed and a licence with no active
 * rules are `NotAssessedRow`s, never a tick and never left out (CLAUDE.md rules 1 and 7). With no
 * rule in play it says nothing is checked and links to the rules editor. With no current result
 * (`report` undefined: the stored one is stale) it says the promotion is not checked yet.
 */
export function ComplianceResults({
  report,
  jurisdictions,
  changed,
}: {
  readonly report: ComplianceReport | undefined;
  /** The licences the operator holds. */
  readonly jurisdictions: readonly string[];
  /** Rule ids the last edit changed, or undefined when no edit was made on this visit. */
  readonly changed?: readonly string[] | undefined;
}) {
  const state = complianceState(report, jurisdictions);
  const held = new Set(jurisdictions);
  const isChanged = (id: string) => changed?.includes(id) ?? false;
  const results = report?.results ?? [];
  const flags = results.filter((r): r is Flag => r.outcome === 'breach');
  const others = results.filter((r) => r.outcome !== 'breach');
  const uncovered = (report?.coverage ?? []).filter(
    (c) => held.has(c.jurisdiction) && c.status !== 'covered',
  );
  return (
    <>
      {state.kind === 'not_checked' ? (
        <div data-testid="not-checked" className="overflow-hidden rounded-sm border border-subtle">
          <NotAssessedRow subject={NOT_CHECKED_SUBJECT} reason={NOT_CHECKED_TEXT} />
        </div>
      ) : null}
      {state.kind === 'unchecked' ? (
        <div
          data-testid="nothing-checked"
          className="flex items-center justify-between gap-6 rounded-sm bg-canvas p-4"
        >
          <div className="grid gap-1">
            <p className="text-sm font-medium text-primary">{NOTHING_CHECKED_TITLE}</p>
            <p className="text-small text-tertiary">
              {nothingCheckedText(jurisdictions.length > 0)}
            </p>
          </div>
          <Button asChild size="sm" variant="secondary">
            <Link href="/settings#own-rules">{ADD_RULES}</Link>
          </Button>
        </div>
      ) : null}
      {flags.map((flag) => (
        <RuleRow key={flag.rule_id} result={flag} changed={isChanged(flag.rule_id)}>
          <FlagCard flag={flag} />
        </RuleRow>
      ))}
      {others.length + uncovered.length === 0 ? null : (
        <div className="overflow-hidden rounded-sm border border-subtle">
          {others.map((r) => (
            <RuleRow key={r.rule_id} result={r} changed={isChanged(r.rule_id)}>
              {r.outcome === 'no_breach' ? (
                <PlainRow result={r} status="success" label={NO_BREACH} />
              ) : r.outcome === 'not_assessed' ? (
                <NotAssessedRow
                  subject={`${r.rule_id} · ${jurisdictionText(r.jurisdiction)}`}
                  reason={plainDetail(r)}
                />
              ) : r.outcome === 'not_applicable' ? (
                <PlainRow
                  result={r}
                  status="neutral"
                  label={`${DOES_NOT_APPLY}: ${NOT_APPLICABLE_REASON[r.reason]}`}
                />
              ) : null}
            </RuleRow>
          ))}
          {uncovered.map((c) => (
            <div key={c.jurisdiction} data-jurisdiction={c.jurisdiction}>
              <NotAssessedRow
                subject={jurisdictionText(c.jurisdiction)}
                reason={LICENCE_REASON[c.reason ?? 'no_ruleset']}
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * The live compliance panel of one generated promotion (spec stage 13, "live compliance is the
 * point of putting chat here"): its summary, what the last edit changed, and the result rule by
 * rule (`ComplianceResults`).
 */
export function CompliancePanel({
  report,
  jurisdictions,
  changed,
}: {
  readonly report: ComplianceReport | undefined;
  /** The licences the operator holds. */
  readonly jurisdictions: readonly string[];
  /** Rule ids the last edit changed, or undefined when no edit was made on this visit. */
  readonly changed?: readonly string[];
}) {
  const state = complianceState(report, jurisdictions);
  return (
    <section
      data-testid="compliance-panel"
      data-state={state.kind}
      aria-labelledby="compliance-title"
      className="grid gap-4 rounded-md bg-surface p-5 shadow-card"
    >
      <div className="grid gap-1">
        <div className="flex items-center justify-between gap-4">
          <h2 id="compliance-title" className="text-base font-bold">
            {COMPLIANCE_TITLE}
          </h2>
          <ComplianceCell report={report} jurisdictions={jurisdictions} />
        </div>
        <p className="text-small text-tertiary">{COMPLIANCE_SUB}</p>
      </div>
      {changed === undefined ? null : (
        <p role="status" data-testid="recheck-line" className="text-small text-secondary">
          {changed.length === 0 ? UNCHANGED_LINE : changedLine(changed)}
        </p>
      )}
      <ComplianceResults report={report} jurisdictions={jurisdictions} changed={changed} />
    </section>
  );
}
