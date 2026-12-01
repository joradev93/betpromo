/**
 * The compliance cell never reads as clean while a held licence was not assessed (design brief
 * §7a, CLAUDE.md rule 7): the licences whose coverage is not complete are counted beside it.
 */
import type { ComplianceReport } from '@betpromo/compliance';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ComplianceCell } from './compliance-cell.tsx';

/** One own 35x rule checked with no breach; UKGC's rules pending, no rules for Curacao. */
const report = {
  results: [{ rule_id: 'OWN-001', outcome: 'no_breach', severity: 'hard', text: 'At most 35x.' }],
  coverage: [
    { jurisdiction: 'internal', status: 'covered', active_rules: 1, pending_rules: 0 },
    {
      jurisdiction: 'UKGC',
      status: 'not_covered',
      active_rules: 0,
      pending_rules: 9,
      reason: 'rules_pending_review',
    },
    {
      jurisdiction: 'Curacao',
      status: 'not_covered',
      active_rules: 0,
      pending_rules: 0,
      reason: 'no_ruleset',
    },
  ],
} as unknown as ComplianceReport;

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('ComplianceCell', () => {
  it('counts the held licences that were not assessed beside a clean result', () => {
    const html = renderToStaticMarkup(
      <ComplianceCell report={report} jurisdictions={['UKGC', 'Curacao']} />,
    );
    expect(text(html)).toContain('No breach of 1 rule checked');
    expect(text(html)).toContain('2 licences not assessed');
  });

  it('a held licence missing from the coverage counts as not assessed too', () => {
    const html = renderToStaticMarkup(
      <ComplianceCell report={report} jurisdictions={['UKGC', 'MGA']} />,
    );
    expect(text(html)).toContain('2 licences not assessed');
  });

  it('says nothing about licences when every held one is covered', () => {
    const html = renderToStaticMarkup(<ComplianceCell report={report} jurisdictions={[]} />);
    expect(text(html)).not.toContain('licence');
  });

  it('one licence is singular', () => {
    const html = renderToStaticMarkup(
      <ComplianceCell report={report} jurisdictions={['Curacao']} />,
    );
    expect(text(html)).toContain('1 licence not assessed');
  });
});
