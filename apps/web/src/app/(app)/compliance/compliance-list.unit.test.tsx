import type { ComplianceReport } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { OwnCompliance } from '@/data/compliance.ts';
import { ComplianceList } from './compliance-list.tsx';

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const RULE_URL = 'https://example.org/ukgc/rule-1';

const promotion = {
  id: 'own-1',
  source: 'website' as const,
  sourceRef: 'https://acme.example/promos',
  promotion: parsePromotion({
    name: 'Welcome offer',
    raw_text: 'Welcome offer',
    components: [{ vertical: 'casino', logic: {} }],
  }),
};

const cited = {
  rule_id: 'UKGC-BON-001',
  jurisdiction: 'UKGC',
  template: 'MAX_WAGERING',
  severity: 'hard',
  text: 'rule text',
  citation: { document: 'RTS 7', url: RULE_URL },
} as const;

const pendingCoverage: ComplianceReport['coverage'] = [
  {
    jurisdiction: 'UKGC',
    status: 'not_covered',
    active_rules: 0,
    pending_rules: 3,
    reason: 'rules_pending_review',
  },
  {
    jurisdiction: 'Curacao',
    status: 'not_covered',
    active_rules: 0,
    pending_rules: 0,
    reason: 'no_ruleset',
  },
];

const render = (items: readonly OwnCompliance[], jurisdictions: readonly string[], flags = 0) =>
  renderToStaticMarkup(
    <ComplianceList items={items} jurisdictions={jurisdictions} flags={flags} />,
  );

describe('ComplianceList', () => {
  it('shows an uncovered jurisdiction as not assessed, with its reason and no check icon', () => {
    const html = render(
      [
        {
          promotion,
          state: 'current',
          report: { results: [], coverage: pendingCoverage },
        },
      ],
      ['UKGC', 'Curacao'],
    );
    expect(html.match(/data-honesty="not-assessed"/g)).toHaveLength(2);
    const t = text(html);
    expect(t).toContain('rules pending review');
    expect(t).toContain('rules not yet covered');
    expect(html).not.toMatch(/<svg|✓|✔/);
    expect(html).not.toMatch(/bg-success/);
  });

  it('renders a breach as a flag card with its rule id and a link to the rule source', () => {
    const html = render(
      [
        {
          promotion,
          state: 'current',
          report: {
            results: [{ ...cited, outcome: 'breach', detail: 'Wagering above 10x' }],
            coverage: [],
          },
        },
      ],
      ['UKGC'],
      1,
    );
    const t = text(html);
    expect(t).toContain('Compliance flags · 1 need review');
    expect(t).toContain('UKGC-BON-001');
    expect(t).toContain('Hard');
    expect(t).toContain('Wagering above 10x');
    expect(html).toMatch(new RegExp(`<a [^>]*href="${RULE_URL}"`));
  });

  it('shows a rule that could not be assessed with its reason and detail', () => {
    const html = render(
      [
        {
          promotion,
          state: 'current',
          report: {
            results: [
              {
                ...cited,
                outcome: 'not_assessed',
                reason: 'not_stated',
                detail: 'No wagering basis stated',
              },
            ],
            coverage: [],
          },
        },
      ],
      ['UKGC'],
    );
    expect(html.match(/data-honesty="not-assessed"/g)).toHaveLength(1);
    expect(text(html)).toContain('No wagering basis stated');
  });

  it('says so once when no licence jurisdictions are set', () => {
    const html = render([{ promotion, state: 'not_checked' }], []);
    expect(text(html)).toContain('No licence jurisdictions set');
  });

  it('shows a promotion without a current result as not checked yet, with no flag', () => {
    const html = render([{ promotion, state: 'not_checked' }], ['UKGC']);
    const t = text(html);
    expect(t).toContain('Not checked yet');
    expect(t).toContain('Compliance flags · 0 need review');
    expect(html).not.toContain('data-flag-card');
  });

  it('shows an empty state when the operator has no promotions', () => {
    expect(text(render([], ['UKGC']))).toContain('No promotions of yours to check yet.');
  });
});

describe('UnreadableRules', () => {
  it('says how many own rules could not be read and links to them; nothing when none', async () => {
    const { UnreadableRules } = await import('./unreadable-rules.tsx');
    expect(renderToStaticMarkup(<UnreadableRules count={0} />)).toBe('');
    const one = text(renderToStaticMarkup(<UnreadableRules count={1} />));
    expect(one).toContain('One of your rules could not be read.');
    expect(one).toContain('not checked against it');
    expect(renderToStaticMarkup(<UnreadableRules count={2} />)).toContain(
      'href="/settings#own-rules"',
    );
  });
});
