import type { ComplianceReport, RuleResult } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { Reason } from '@betpromo/generation';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sheet } from '@/components/ui/sheet.tsx';
import type { LineDraft } from '@/data/line-drafts.ts';
import { DraftDrawerView } from './draft-drawer.tsx';

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const promotion: ParsedPromotion = {
  name: 'Deposit match bonus',
  raw_text: 'Deposit match bonus\nDeposit and get a 100% bonus. Wagering 30x applies to the bonus.',
  currency: 'GBP',
  verticals: ['casino'],
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'deposit', evidence: 'Deposit' },
        effect: { value: 'deposit_match', evidence: 'a 100% bonus' },
        reward_form: { value: 'bonus', evidence: 'bonus' },
      },
      match_percent: 100,
      wagering_requirement: 30,
    },
  ],
};

const source = { competitor_id: 'c-spin', competitor_label: 'spinfield.example' } as const;
const reasons: Reason[] = [
  {
    kind: 'value',
    at: 0,
    field: 'match_percent',
    value: 100,
    stance: 'conservative',
    rule: 'median',
    sources: [{ ...source, promotion_id: 'p1', promotion_name: 'Welcome', value: 100 }],
    decisive: [{ ...source, promotion_id: 'p1', promotion_name: 'Welcome', value: 100 }],
    alternative: { stance: 'aggressive', value: 110 },
    text: 'The middle value of what competitors offer.',
  },
] as unknown as Reason[];

const cited = {
  jurisdiction: 'internal',
  severity: 'hard',
  citation: { document: 'Acme promotional policy v3', url: 'https://acme.example/policy' },
} as const;
const termsLink = {
  ...cited,
  rule_id: 'OWN-002',
  template: 'TERMS_REACHABLE',
  text: 'Every promotion must have a terms link.',
  outcome: 'not_assessed',
  reason: 'not_published',
  detail: 'The terms link appears after publishing.',
} as RuleResult;
const wagering = {
  ...cited,
  rule_id: 'OWN-001',
  template: 'MAX_WAGERING',
  text: 'We never exceed 35x wagering.',
  outcome: 'no_breach',
} as RuleResult;
const report: ComplianceReport = { results: [wagering, termsLink], coverage: [] };

const draft: LineDraft = {
  id: '42',
  origin: { kind: 'gap', vertical: 'casino', row: 'deposit_offer', form: 'bonus', covered_by: 2 },
  promotion,
  reasons,
  report,
  createdAt: '2026-12-01T09:00:00.000Z',
};

function view(d: LineDraft = draft): string {
  return renderToStaticMarkup(
    <Sheet open>
      <DraftDrawerView draft={d} line="Deposit offer · bonus" jurisdictions={[]} />
    </Sheet>,
  );
}

describe('DraftDrawerView', () => {
  const html = view();
  const plain = text(html);

  it('is titled by the draft and says which line it is the draft of', () => {
    expect(html).toMatch(/<h2[^>]*>Deposit match bonus<\/h2>/);
    expect(plain).toContain('Your draft for Deposit offer · bonus');
    expect(plain).toContain('Fills a gap: 2 competitors offer it and you do not.');
  });

  it("links the draft's line page, for chat and export (S10h: /generate is gone)", () => {
    expect(html).toMatch(/<a[^>]*href="\/compare\/[^"]*\?tab=draft"[^>]*>Open in generator<\/a>/);
  });

  it('shows each stated value with where it came from, and the drafted terms', () => {
    expect(html).toMatch(
      /data-field="match_percent"[^]*?data-reason=""[^>]*>Same as spinfield.example/,
    );
    expect(plain).toContain('Wagering 30x applies to the bonus.');
    // No field key reaches the operator.
    expect(plain).not.toMatch(/\b(match_percent|wagering_requirement|reward_form)\b/);
  });

  it('shows the compliance result rule by rule: the terms link is not assessed, never passed', () => {
    const terms = html.match(/data-rule-id="OWN-002"[^]*?<\/div><\/div>/)?.[0] ?? '';
    expect(terms).toContain('data-honesty="not-assessed"');
    expect(text(terms)).toContain('The terms link appears after publishing.');
    expect(text(terms)).not.toContain('No breach');
    expect(html).toMatch(/data-rule-id="OWN-001" data-outcome="no_breach"/);
    expect(plain).toContain('1 not assessed');
  });

  it('says "not checked yet" when there is no current result, never a pass', () => {
    const unchecked = view({ ...draft, report: undefined });
    expect(unchecked).toContain('data-compliance="not_checked"');
    expect(text(unchecked)).toContain('not checked yet against your current rules and licences');
    expect(unchecked).not.toContain('No breach');
  });

  it('shows a breach as a cited flag', () => {
    const flagged = view({
      ...draft,
      report: {
        results: [{ ...wagering, outcome: 'breach', detail: 'Wagering 40x is above 35x.' }],
        coverage: [],
      },
    });
    expect(flagged).toMatch(/data-flag-card[^>]*data-rule-id="OWN-001"/);
    expect(text(flagged)).toContain('Breaks 1 rule');
  });
});
