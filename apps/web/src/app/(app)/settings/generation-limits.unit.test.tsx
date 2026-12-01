/**
 * The "Generation limits" section of /settings (backlog design 2026-12-01, item 2): numbers only,
 * blank is no limit, and a warning when a lowest wagering is above an own rule's maximum.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./limits-actions.ts', () => ({ saveGenerationLimitsAction: vi.fn() }));

const { GenerationLimitsForm } = await import('./generation-limits.tsx');
const { EMPTY_FORM, formOfLimits, keepCurrency, limitsOfForm, nextNumber, wageringConflicts } =
  await import('./limits-form.ts');
const copy = await import('./limits-copy.ts');

describe('limitsOfForm', () => {
  it('blank fields are no limit', () => {
    expect(limitsOfForm(EMPTY_FORM)).toEqual({ ok: true, limits: {} });
  });

  it('reads every limit as a number, the currency in capitals', () => {
    expect(
      limitsOfForm({
        min_wagering: '20',
        max_wagering: '35.5',
        max_bonus: '500',
        currency: 'gbp',
        max_match_percent: '100',
        max_free_spins: '50',
      }),
    ).toEqual({
      ok: true,
      limits: {
        min_wagering: 20,
        max_wagering: 35.5,
        max_bonus: { amount: 500, currency: 'GBP' },
        max_match_percent: 100,
        max_free_spins: 50,
      },
    });
  });

  it('refuses zero, a fractional spin count, a lowest above the highest and a missing currency', () => {
    expect(
      limitsOfForm({
        ...EMPTY_FORM,
        min_wagering: '40',
        max_wagering: '35',
        max_match_percent: '0',
        max_free_spins: '2.5',
        max_bonus: '100',
        currency: '',
      }),
    ).toEqual({
      ok: false,
      errors: {
        min_wagering: copy.MIN_ABOVE_MAX,
        max_match_percent: copy.NOT_A_NUMBER,
        max_free_spins: copy.NOT_WHOLE,
        currency: copy.CURRENCY_REQUIRED,
      },
    });
  });

  it('a spin count too large to store is refused with a plain message', () => {
    expect(limitsOfForm({ ...EMPTY_FORM, max_free_spins: '99999999999' })).toEqual({
      ok: false,
      errors: { max_free_spins: copy.TOO_LARGE },
    });
  });

  it('a currency without an amount is no limit', () => {
    expect(limitsOfForm({ ...EMPTY_FORM, currency: 'EUR' })).toEqual({ ok: true, limits: {} });
  });

  it('round-trips with formOfLimits, offering the operator currency when none is saved', () => {
    const limits = { max_wagering: 35, max_bonus: { amount: 200, currency: 'EUR' } };
    expect(limitsOfForm(formOfLimits(limits, 'GBP'))).toEqual({ ok: true, limits });
    expect(formOfLimits({}, 'GBP')).toEqual({ ...EMPTY_FORM, currency: 'GBP' });
  });
});

describe('inputs keep only what they accept', () => {
  it('a number box keeps one number: a comma is a point, anything else keeps the old value', () => {
    expect(nextNumber('40,5', '4', false)).toBe('40.5');
    expect(nextNumber('40x', '4', false)).toBe('40');
    expect(nextNumber('40x–50x', '35', false)).toBe('35');
    expect(nextNumber('3a', '3', false)).toBe('3');
    expect(nextNumber('12a3', '12', true)).toBe('123');
  });

  it('a currency is three capital letters', () => {
    expect(keepCurrency('g b p 1')).toBe('GBP');
    expect(keepCurrency('eurx')).toBe('EUR');
  });
});

it("the form refuses spin counts above the generator's own maximum", async () => {
  const { MAX_FREE_SPINS } = await import('@betpromo/generation');
  expect(limitsOfForm({ ...EMPTY_FORM, max_free_spins: String(MAX_FREE_SPINS) }).ok).toBe(true);
  expect(limitsOfForm({ ...EMPTY_FORM, max_free_spins: String(MAX_FREE_SPINS + 1) }).ok).toBe(
    false,
  );
});

describe('wageringConflicts', () => {
  const rules = [
    { id: 'OWN-003', max: 35 },
    { id: 'OWN-004', max: 50 },
  ];
  it('names each own rule whose maximum is below the lowest wagering typed', () => {
    expect(wageringConflicts('40', rules)).toEqual([{ id: 'OWN-003', max: 35 }]);
    expect(wageringConflicts('35', rules)).toEqual([]);
    expect(wageringConflicts('', rules)).toEqual([]);
  });
});

describe('GenerationLimitsForm', () => {
  it('every limit has an info icon that names it, with a short plain explanation', () => {
    const html = renderToStaticMarkup(
      <GenerationLimitsForm saved={EMPTY_FORM} wageringRules={[]} />,
    );
    const labels = [
      copy.MIN_WAGERING_LABEL,
      copy.MAX_WAGERING_LABEL,
      copy.MAX_MATCH_LABEL,
      copy.MAX_BONUS_LABEL,
      copy.CURRENCY_LABEL,
      copy.MAX_SPINS_LABEL,
    ];
    expect(html.match(/data-info-tip=/g)?.length).toBe(labels.length);
    for (const label of labels) expect(html).toContain(`aria-label="About ${label}"`);
    for (const info of [
      copy.MIN_WAGERING_INFO,
      copy.MAX_WAGERING_INFO,
      copy.MAX_MATCH_INFO,
      copy.MAX_BONUS_INFO,
      copy.CURRENCY_INFO,
      copy.MAX_SPINS_INFO,
    ]) {
      expect(info.length).toBeLessThanOrEqual(110);
      expect(info).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
    }
  });

  it('shows every limit as a numbers-only input with its unit, blank meaning no limit', () => {
    const html = renderToStaticMarkup(
      <GenerationLimitsForm saved={EMPTY_FORM} wageringRules={[]} />,
    );
    for (const label of [
      copy.MIN_WAGERING_LABEL,
      copy.MAX_WAGERING_LABEL,
      copy.MAX_BONUS_LABEL,
      copy.MAX_MATCH_LABEL,
      copy.MAX_SPINS_LABEL,
    ]) {
      expect(html).toContain(label);
    }
    expect(html.match(/inputMode="decimal"/g)?.length).toBe(4);
    expect(html.match(/inputMode="numeric"/g)?.length).toBe(1);
    expect(html).toContain(copy.BLANK_HINT);
    expect(html).not.toContain('data-testid="limit-conflict"');
  });

  it('warns when the saved lowest wagering is above an own rule maximum: the rule wins', () => {
    const html = renderToStaticMarkup(
      <GenerationLimitsForm
        saved={{ ...EMPTY_FORM, min_wagering: '40' }}
        wageringRules={[{ id: 'OWN-003', max: 35 }]}
      />,
    );
    expect(html).toContain('data-testid="limit-conflict"');
    expect(html).toContain(copy.conflictText('OWN-003', 35, 40));
  });

  it('uses plain words only: no field keys, no technical terms', () => {
    const html = renderToStaticMarkup(
      <GenerationLimitsForm saved={EMPTY_FORM} wageringRules={[]} />,
    );
    const text = html.replace(/<[^>]+>/g, ' ');
    expect(text).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
  });
});
