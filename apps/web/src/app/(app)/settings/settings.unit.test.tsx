import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./actions.ts', () => ({
  addCompetitorAction: vi.fn(),
  saveProductsAction: vi.fn(),
}));

const { AddCompetitor } = await import('./add-competitor.tsx');
const { ProductsForm, toggle } = await import('./products-form.tsx');
const { rescanLine } = await import('./copy.ts');

describe('rescanLine (spec stage 02)', () => {
  it('names the added products', () => {
    expect(rescanLine(['live_casino'])).toBe(
      "You added Live casino. Your competitors haven't been read for live casino promotions yet — comparisons will be incomplete until they are.",
    );
    expect(rescanLine(['casino', 'live_casino'])).toMatch(
      /^You added Casino and Live casino\. .* for casino and live casino promotions yet/,
    );
  });
});

describe('AddCompetitor', () => {
  it('shows the count and an enabled button below the limit', () => {
    const html = renderToStaticMarkup(<AddCompetitor count={2} limit={3} />);
    expect(html).toContain('2 of 3 used');
    expect(html).toMatch(/<button[^>]*data-testid="add-competitor"(?![^>]*disabled)[^>]*>/);
  });

  it('is disabled at the limit and says why', () => {
    const html = renderToStaticMarkup(<AddCompetitor count={3} limit={3} />);
    expect(html).toContain('The competitor limit is reached.');
    expect(html).toMatch(/<button[^>]*disabled[^>]*data-testid="add-competitor"/);
  });
});

describe('ProductsForm', () => {
  it('checks the saved products, offers only the MVP ones and starts with Save disabled', () => {
    const html = renderToStaticMarkup(<ProductsForm saved={['casino']} />);
    expect(html).toMatch(/id="settings-product-casino"[^>]*checked/);
    expect(html).not.toMatch(/id="settings-product-live_casino"[^>]*checked/);
    expect(html).toMatch(/id="settings-product-poker"[^>]*disabled/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*data-testid="save-products"/);
  });

  it('toggle keeps the catalogue order', () => {
    expect(toggle(['live_casino'], 'casino')).toEqual(['casino', 'live_casino']);
    expect(toggle(['casino', 'live_casino'], 'casino')).toEqual(['live_casino']);
  });
});
