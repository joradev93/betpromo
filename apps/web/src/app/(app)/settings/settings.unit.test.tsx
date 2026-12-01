import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./actions.ts', () => ({
  addCompetitorAction: vi.fn(),
  saveProductsAction: vi.fn(),
  saveOwnRuleAction: vi.fn(),
  deleteOwnRuleAction: vi.fn(),
  removeCompetitorAction: vi.fn(),
}));

const { AddCompetitor } = await import('./add-competitor.tsx');
const { ProductsForm, toggle } = await import('./products-form.tsx');
const { rescanLine, REMOVE_DESCRIPTION } = await import('./copy.ts');
const { OwnRules, productsText } = await import('./own-rules.tsx');
const { KindHelpBlock, MaxInput, changeDraft, draftOf, formOf, productOptionsFor } =
  await import('./rule-form.tsx');
const copy = await import('./copy.ts');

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

const CASINO_ONLY = [{ value: 'casino', label: 'Casino' }] as const;
const LIVE_RULE = {
  kind: 'max_wagering',
  text: 'We never exceed 35x wagering.',
  products: ['live_casino'],
  severity: 'hard',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  max: '35',
  basis: '',
  scope: '',
} as const;

describe('own rules: a product removed after the rule was saved', () => {
  it('names it as no longer in the products, never an empty cell', () => {
    expect(productsText(LIVE_RULE, CASINO_ONLY)).toBe('Live casino (no longer in your products)');
    const html = renderToStaticMarkup(
      <OwnRules
        rules={[{ id: 'OWN-001', kind: 'max_wagering', form: LIVE_RULE }]}
        fieldOptions={[]}
        products={CASINO_ONLY}
      />,
    );
    expect(html).toContain('Live casino (no longer in your products)');
  });

  it('keeps offering it in the edit form, so the rule can be saved as it is', () => {
    expect(productOptionsFor(LIVE_RULE, CASINO_ONLY)).toEqual([
      { value: 'casino', label: 'Casino' },
      { value: 'live_casino', label: 'Live casino (no longer in your products)' },
    ]);
    expect(productOptionsFor(undefined, CASINO_ONLY)).toEqual(CASINO_ONLY);
  });
});

describe('own rules: a stored rule that cannot be read', () => {
  it('is listed as not readable, with Delete and no Edit', () => {
    const html = renderToStaticMarkup(
      <OwnRules rules={[]} unreadable={['OWN-900']} fieldOptions={[]} products={CASINO_ONLY} />,
    );
    expect(html).toContain('This rule could not be read, so it is not checked.');
    expect(html).toContain('aria-label="Delete OWN-900"');
    expect(html).not.toContain('aria-label="Edit OWN-900"');
    expect(html).not.toContain('data-testid="rules-empty"');
  });
});

describe('removing a competitor: the dialog copy', () => {
  it('names what is deleted and says the scan log is kept', () => {
    expect(REMOVE_DESCRIPTION).not.toContain('scan history');
    expect(REMOVE_DESCRIPTION).toContain('nightly scan records');
    expect(REMOVE_DESCRIPTION).toContain('keeps its entries');
  });
});

describe('the rule form: "The rule in your words" (item 4)', () => {
  it('follows the values of a new rule until the operator types in the text box', () => {
    let draft = draftOf(undefined);
    expect(draft.text).toBe('');
    draft = changeDraft(draft, { max: '35' });
    expect(draft.text).toBe('Wagering must not exceed 35x.');
    draft = changeDraft(draft, { basis: 'bonus', scope: 'component' });
    expect(draft.text).toBe('Wagering must not exceed 35x the bonus on each part of the offer.');
    draft = changeDraft(draft, { kind: 'terms_reachable' });
    expect(draft.text).toBe('Every promotion must have a terms link.');
    draft = changeDraft(draft, { kind: 'prohibited_phrase', phrases: 'risk-free\nguaranteed' });
    expect(draft.text).toBe('We never use: risk-free, guaranteed.');
  });

  it('keeps what the operator typed, also when the values change afterwards', () => {
    let draft = changeDraft(draftOf(undefined), { max: '35' });
    draft = changeDraft(draft, { text: 'No more than 35x, ever.' });
    draft = changeDraft(draft, { max: '40', kind: 'terms_reachable' });
    expect(draft.text).toBe('No more than 35x, ever.');
  });

  it('goes back to the default text when the operator empties the text box', () => {
    let draft = changeDraft(draftOf(undefined), { max: '35' });
    draft = changeDraft(draft, { text: 'Mine.' });
    draft = changeDraft(draft, { text: '' });
    expect(draft.textIsOwn).toBe(false);
    draft = changeDraft(draft, { max: '40' });
    expect(draft.text).toBe('Wagering must not exceed 40x.');
  });

  it('does not blink empty while a decimal is typed', () => {
    expect(changeDraft(draftOf(undefined), { max: '35.' }).text).toBe(
      'Wagering must not exceed 35x.',
    );
  });

  it('never rewrites the stored text of a rule being edited', () => {
    const draft = changeDraft(draftOf(LIVE_RULE), { max: '40', basis: 'winnings' });
    expect(draft.text).toBe(LIVE_RULE.text);
    expect(formOf(draft)).toMatchObject({ text: LIVE_RULE.text, max: '40', basis: 'winnings' });
  });
});

describe('the rule form: highest wagering is numbers only (item 3)', () => {
  it('shows the "x" next to the input, not inside it', () => {
    const html = renderToStaticMarkup(<MaxInput value="35" onChange={() => undefined} />);
    expect(html).toMatch(/<input[^>]*id="rule-max"[^>]*value="35"/);
    expect(html).toMatch(/<input[^>]*id="rule-max"[^>]*\/>\s*<span[^>]*>x<\/span>/);
  });
});

describe('the rule form: what each kind checks (item 6)', () => {
  it('says what the rule checks, gives an example and says when it is not checked', () => {
    const html = renderToStaticMarkup(<KindHelpBlock kind="max_wagering" />);
    expect(html).toContain('Checks every part of a promotion that has a wagering requirement.');
    expect(html).toContain('Example: your limit is 35x');
    expect(html).toContain('not checked, not as passed');
  });
});

describe('the rule form: policy document and link are optional (item 5)', () => {
  it('labels both inputs as optional', () => {
    expect(copy.DOCUMENT_FIELD).toBe('Policy document (optional)');
    expect(copy.URL_FIELD).toBe('Link (optional)');
  });
});

describe('own rules table: the citation column (item 5)', () => {
  const table = (form: typeof LIVE_RULE | Record<string, unknown>): string =>
    renderToStaticMarkup(
      <OwnRules
        rules={[{ id: 'OWN-007', kind: 'max_wagering', form: form as typeof LIVE_RULE }]}
        fieldOptions={[]}
        products={CASINO_ONLY}
      />,
    );

  it('links the policy document when the rule has one', () => {
    expect(table(LIVE_RULE)).toMatch(
      /<a href="https:\/\/acme\.example\/policy"[^>]*>Acme promotional policy v3<\/a>/,
    );
  });

  it('says "No policy document" for a rule without one, never an empty link', () => {
    const html = table({ ...LIVE_RULE, document: '', url: '' });
    expect(html).toContain('No policy document');
    expect(html).not.toContain('href');
  });

  it('keeps a link given without a document name', () => {
    const html = table({ ...LIVE_RULE, document: '' });
    expect(html).toContain('No policy document');
    expect(html).toMatch(/<a href="https:\/\/acme\.example\/policy"[^>]*>Policy link<\/a>/);
  });
});
