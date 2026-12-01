import type { Flag } from '@betpromo/compliance';
import { checkPromotion, loadRuleset } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FlagCard } from '@/app/(app)/compliance/flag-card.tsx';
import { plainDetail, plainWhere } from './plain-detail.ts';

/**
 * Flag details in plain words (design 2026-12-01, "Field labels"; no field keys on screen). The
 * details come from the real engine, so a change to its wording shows up here.
 */
const own = (id: string, template: string, value: Record<string, unknown>) => ({
  id,
  jurisdiction: 'internal',
  template,
  value,
  applies_to: 'every part of the offer',
  verticals: 'all',
  severity: 'hard',
  text: 'Our rule.',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  status: 'active',
  verified_on: '2026-12-01',
  verified_by: 'owner@acme.example',
});

async function flagsOf(rules: Record<string, unknown>[], extra: Record<string, unknown>) {
  const report = await checkPromotion({
    promotion: parsePromotion({
      name: 'Welcome offer',
      raw_text: 'Welcome offer\nFree spins. Terms apply.',
      components: [
        { vertical: 'casino', logic: {}, spins_count: 50 },
        { vertical: 'casino', logic: {}, max_bonus: 200 },
        { vertical: 'casino', logic: {} },
      ],
      ...extra,
    }),
    observedOn: '2026-12-01',
    jurisdictions: [],
    ruleset: loadRuleset({ internal: rules }),
  });
  return report.results.filter((r): r is Flag => r.outcome === 'breach');
}

describe('plainDetail', () => {
  it('names fields by their labels and parts of the offer as parts', async () => {
    const [required, conditional] = await flagsOf(
      [
        own('OWN-001', 'REQUIRED_FIELD', { required: [['max_bonus'], ['terms_url']] }),
        own('OWN-002', 'CONDITIONAL_FIELD', { if: 'ends_on', then: ['expiry_days'] }),
      ],
      { ends_on: '2026-12-31' },
    );
    if (required === undefined || conditional === undefined) throw new Error('expected 2 flags');
    // The engine's own words carry field keys …
    expect(required.detail).toContain('max_bonus (component 1)');
    expect(conditional.detail).toContain('ends_on is stated');
    // … the screen's words do not.
    expect(plainDetail(required)).toBe(
      'Not stated: “Maximum bonus” (part 1); “Maximum bonus” (part 3); “Terms link” (the promotion).',
    );
    expect(plainDetail(conditional)).toBe(
      '“End date” is stated but “Days to use it” is not (the promotion).',
    );
  });

  it('names several parts in one list', async () => {
    const [flag] = await flagsOf(
      [own('OWN-003', 'CONDITIONAL_FIELD', { if: 'spins_count', then: ['spin_value', 'max_win'] })],
      {},
    );
    if (flag === undefined) throw new Error('expected a flag');
    expect(
      plainDetail({ ...flag, detail: flag.detail.replace('component 1', 'component 1, 3') }),
    ).toBe('“Free spins” is stated but “Value per spin” or “Maximum win” is not (parts 1 and 3).');
    expect(plainWhere('component 1, 2, 4')).toBe('parts 1, 2 and 4');
  });

  it('leaves the detail of any other rule kind, and an unknown shape, as it is', () => {
    expect(
      plainDetail({ template: 'PROHIBITED_PHRASE', detail: 'The text says "risk_free".' }),
    ).toBe('The text says "risk_free".');
    expect(plainDetail({ template: 'REQUIRED_FIELD', detail: 'Something else.' })).toBe(
      'Something else.',
    );
  });
});

describe('FlagCard', () => {
  it('shows the plain detail, never a field key', async () => {
    const [flag] = await flagsOf(
      [own('OWN-001', 'REQUIRED_FIELD', { required: [['max_bonus']] })],
      {},
    );
    if (flag === undefined) throw new Error('expected a flag');
    const html = renderToStaticMarkup(<FlagCard flag={flag} />);
    expect(html).toContain('Maximum bonus');
    expect(html).toContain('part 1');
    expect(html).not.toContain('max_bonus');
    expect(html).not.toContain('component');
  });
});
