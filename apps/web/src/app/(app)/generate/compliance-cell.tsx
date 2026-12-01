import type { ComplianceReport } from '@betpromo/compliance';
import { NotAssessedNote } from '@/components/honesty/not-assessed-row.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import { complianceState } from './compliance-state.ts';
import {
  NOT_CHECKED_REASON,
  NO_RULES_REASON,
  NO_RULE_APPLIES,
  breaksText,
  clearText,
  licencesText,
  warningsText,
} from './copy.ts';

/**
 * A promotion's compliance in one line: breaches by severity, or the rules checked without a
 * breach, and beside either the count of rules that could not be assessed and of the held
 * licences that were not (fully) assessed. With no rule in play it says so; it is never a tick for
 * something not checked (design brief §7a).
 */
export function ComplianceCell({
  report,
  jurisdictions,
}: {
  readonly report: ComplianceReport | undefined;
  /** The licences the operator holds. */
  readonly jurisdictions: readonly string[];
}) {
  const state = complianceState(report, jurisdictions);
  if (state.kind === 'not_checked') {
    return (
      <span data-compliance="not_checked">
        <NotAssessedNote reason={NOT_CHECKED_REASON} />
      </span>
    );
  }
  if (state.kind === 'unchecked') {
    return (
      <span data-compliance="unchecked">
        <NotAssessedNote reason={NO_RULES_REASON} />
      </span>
    );
  }
  const notAssessed = (
    <>
      {state.notAssessed > 0 ? <NotAssessedNote count={state.notAssessed} /> : null}
      {state.licencesNotAssessed > 0 ? (
        <NotAssessedNote count={state.licencesNotAssessed} noun={licencesText} />
      ) : null}
    </>
  );
  if (state.kind === 'breach') {
    return (
      <span data-compliance="breach" className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {state.hard > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-danger">
            <StatusDot status="danger" />
            {breaksText(state.hard)}
          </span>
        ) : null}
        {state.soft > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-warning">
            <StatusDot status="warning" />
            {warningsText(state.soft)}
          </span>
        ) : null}
        {notAssessed}
      </span>
    );
  }
  return (
    <span data-compliance="clear" className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {state.checked > 0 ? (
        <span className="inline-flex items-center gap-1.5 text-secondary">
          <StatusDot status="success" />
          {clearText(state.checked)}
        </span>
      ) : state.notAssessed === 0 && state.licencesNotAssessed === 0 ? (
        <span className="inline-flex items-center gap-1.5 text-tertiary">
          <StatusDot status="neutral" />
          {NO_RULE_APPLIES}
        </span>
      ) : null}
      {notAssessed}
    </span>
  );
}
