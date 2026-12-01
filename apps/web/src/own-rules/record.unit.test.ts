import { ruleSchema } from '@betpromo/compliance';
import { describe, expect, it } from 'vitest';
import type { RuleForm } from './kinds.ts';
import { RULE_KINDS } from './kinds.ts';
import { fromRuleRecord, ownRuleId, ruleFieldOptions, toRuleRecord } from './record.ts';

/**
 * Form → rule record (design 2026-12-01, "Own rules"): every kind gives a record the rule schema
 * accepts, with jurisdiction internal, status active, verified on the save date by the signed-in
 * account; and a stored record gives back the form it was made from.
 */
const META = { id: 'OWN-007', today: '2026-12-01', email: 'owner@acme.example' } as const;
const VERTICALS = ['casino', 'live_casino'] as const;

const common = {
  text: 'We never exceed 35x wagering.',
  products: 'all',
  severity: 'hard',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
} as const;

const FORMS: { readonly [K in RuleForm['kind']]: Extract<RuleForm, { kind: K }> } = {
  max_wagering: { ...common, kind: 'max_wagering', max: '35', basis: '', scope: '' },
  required_field: {
    ...common,
    kind: 'required_field',
    fields: ['expiry_days', 'min_deposit'],
  },
  prohibited_phrase: {
    ...common,
    kind: 'prohibited_phrase',
    phrases: ['risk-free', 'бесплатно'],
  },
  conditional_field: {
    ...common,
    kind: 'conditional_field',
    if: 'wagering_requirement',
    then: ['wagering_applies_to'],
  },
  terms_reachable: { ...common, kind: 'terms_reachable' },
};

const ok = (form: RuleForm) => {
  const result = toRuleRecord(form, META, VERTICALS);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.rule;
};

describe('toRuleRecord', () => {
  it('covers exactly the five kinds', () => {
    expect([...RULE_KINDS].sort()).toEqual(Object.keys(FORMS).sort());
  });

  for (const kind of RULE_KINDS) {
    it(`${kind}: a record the rule schema accepts, internal, active and verified`, () => {
      const rule = ok(FORMS[kind]);
      expect(ruleSchema.safeParse(rule).success).toBe(true);
      expect(rule).toMatchObject({
        id: 'OWN-007',
        jurisdiction: 'internal',
        status: 'active',
        verified_on: '2026-12-01',
        verified_by: 'owner@acme.example',
        severity: 'hard',
        verticals: 'all',
        text: common.text,
        document: common.document,
        url: common.url,
      });
      expect(rule.applies_to.length).toBeGreaterThan(0);
    });

    it(`${kind}: the stored record gives back its form`, () => {
      expect(fromRuleRecord(ok(FORMS[kind]))).toEqual(FORMS[kind]);
    });
  }

  it('maps each kind to its template and value', () => {
    expect(ok(FORMS.max_wagering)).toMatchObject({
      template: 'MAX_WAGERING',
      value: { max: 35 },
    });
    expect(ok(FORMS.max_wagering).value).toEqual({ max: 35 });
    expect(ok(FORMS.required_field)).toMatchObject({
      template: 'REQUIRED_FIELD',
      value: { required: [['expiry_days'], ['min_deposit']] },
    });
    expect(ok(FORMS.prohibited_phrase).template).toBe('PROHIBITED_PHRASE');
    expect(ok(FORMS.conditional_field)).toMatchObject({
      template: 'CONDITIONAL_FIELD',
      value: { if: 'wagering_requirement', then: ['wagering_applies_to'] },
    });
    expect(ok(FORMS.terms_reachable)).toMatchObject({ template: 'TERMS_REACHABLE', value: {} });
  });

  it('keeps an optional wagering basis and scope only when chosen', () => {
    const rule = ok({ ...FORMS.max_wagering, max: '35x', basis: 'bonus', scope: 'component' });
    expect(rule.value).toEqual({ max: 35, basis: 'bonus', scope: 'component' });
  });

  it('scopes a rule to the chosen products, with offers for several products', () => {
    const rule = ok({ ...FORMS.max_wagering, products: ['live_casino'] });
    expect(rule.verticals).toEqual(['live_casino', 'multi']);
    expect(fromRuleRecord(rule)?.products).toEqual(['live_casino']);
  });

  it('trims what the operator typed', () => {
    const rule = ok({ ...FORMS.terms_reachable, text: '  Terms must open.  ', document: ' P ' });
    expect(rule.text).toBe('Terms must open.');
    expect(rule.document).toBe('P');
  });

  it('drops empty and repeated phrases', () => {
    const rule = ok({ ...FORMS.prohibited_phrase, phrases: [' Free ', '', 'free', 'no  risk'] });
    expect(fromRuleRecord(rule)).toMatchObject({ phrases: ['Free', 'no risk'] });
  });

  it('names each missing or wrong input in plain words', () => {
    const result = toRuleRecord(
      { ...FORMS.max_wagering, text: ' ', document: '', url: 'acme.example', max: '0' },
      META,
      VERTICALS,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(['max', 'text', 'url']);
    for (const message of Object.values(result.errors)) {
      expect(message).not.toMatch(/template|regex|MAX_WAGERING|_|\{/);
    }
  });

  it('refuses a form with nothing to check', () => {
    const check = (form: RuleForm) => {
      const result = toRuleRecord(form, META, VERTICALS);
      return result.ok ? [] : Object.keys(result.errors);
    };
    expect(check({ ...FORMS.required_field, fields: [] })).toEqual(['fields']);
    expect(check({ ...FORMS.prohibited_phrase, phrases: ['  '] })).toEqual(['phrases']);
    expect(check({ ...FORMS.conditional_field, if: '' })).toEqual(['if']);
    expect(check({ ...FORMS.conditional_field, then: [] })).toEqual(['then']);
    expect(check({ ...FORMS.conditional_field, then: ['wagering_requirement'] })).toEqual(['then']);
    expect(check({ ...FORMS.max_wagering, max: 'lots' })).toEqual(['max']);
    expect(check({ ...FORMS.max_wagering, products: [] })).toEqual(['products']);
  });

  it('refuses a field or product the form does not offer', () => {
    const fields = toRuleRecord({ ...FORMS.required_field, fields: ['raw_text'] }, META, VERTICALS);
    expect(fields.ok).toBe(false);
    const products = toRuleRecord({ ...FORMS.max_wagering, products: ['poker'] }, META, VERTICALS);
    expect(products.ok).toBe(false);
  });
});

describe('toRuleRecord: the policy link', () => {
  it('accepts http:// and https:// links, and its message names both', () => {
    for (const url of ['http://acme.example/policy', 'https://acme.example/policy']) {
      expect(toRuleRecord({ ...FORMS.max_wagering, url }, META, VERTICALS).ok).toBe(true);
    }
    const result = toRuleRecord(
      { ...FORMS.max_wagering, url: 'ftp://acme.example' },
      META,
      VERTICALS,
    );
    if (result.ok) throw new Error('expected an error');
    expect(result.errors.url).toContain('http://');
    expect(result.errors.url).toContain('https://');
  });
});

describe('toRuleRecord: a rule with no policy document (owner decision 2026-12-01)', () => {
  it('saves a rule with neither a document nor a link, and leaves both out of the record', () => {
    const rule = ok({ ...FORMS.max_wagering, document: '  ', url: ' ' });
    expect(rule).not.toHaveProperty('document');
    expect(rule).not.toHaveProperty('url');
    expect(ruleSchema.safeParse(rule).success).toBe(true);
    expect(fromRuleRecord(rule)).toMatchObject({ document: '', url: '' });
  });

  it('saves a link without a document name', () => {
    const rule = ok({ ...FORMS.max_wagering, document: '' });
    expect(rule).not.toHaveProperty('document');
    expect(rule.url).toBe(common.url);
    expect(fromRuleRecord(rule)).toMatchObject({ document: '', url: common.url });
  });

  it('saves a document name without a link', () => {
    const rule = ok({ ...FORMS.max_wagering, url: '' });
    expect(rule.document).toBe(common.document);
    expect(rule).not.toHaveProperty('url');
  });

  it('still refuses a link that is not a web address', () => {
    const result = toRuleRecord({ ...FORMS.max_wagering, url: 'acme.example' }, META, VERTICALS);
    expect(result.ok ? [] : Object.keys(result.errors)).toEqual(['url']);
  });
});

describe('toRuleRecord: a product removed after the rule was saved', () => {
  // The rule was scoped to live casino; the operator then removed live casino from the products.
  const onlyCasino = ['casino'] as const;

  it('keeps the removed product when the rule already had it, so an edit can be saved', () => {
    const form = { ...FORMS.max_wagering, products: ['live_casino'] } as const;
    const result = toRuleRecord(form, META, onlyCasino, ['live_casino']);
    expect(result.ok).toBe(true);
    expect(result.ok && result.rule.verticals).toEqual(['live_casino', 'multi']);
  });

  it('still refuses a product that is neither offered nor already on the rule', () => {
    const form = { ...FORMS.max_wagering, products: ['live_casino'] } as const;
    expect(toRuleRecord(form, META, onlyCasino).ok).toBe(false);
    expect(toRuleRecord(form, META, onlyCasino, ['sports']).ok).toBe(false);
  });
});

describe('ruleFieldOptions', () => {
  it('offers only fields the rule schema accepts, each with a plain label', () => {
    const options = ruleFieldOptions();
    expect(options.length).toBeGreaterThan(10);
    for (const { field, label } of options) {
      expect(label).not.toContain('_');
      const parsed = ruleSchema.safeParse({
        ...ok(FORMS.required_field),
        value: { required: [[field]] },
      });
      expect(parsed.success, field).toBe(true);
    }
    expect(options.map((o) => o.field)).toContain('wagering_requirement');
    expect(options.map((o) => o.field)).toContain('terms_url');
    expect(options.map((o) => o.field)).not.toContain('name');
    expect(options.map((o) => o.field)).not.toContain('raw_text');
  });
});

describe('ownRuleId', () => {
  it('formats a rule number as an id the rule schema accepts', () => {
    expect(ownRuleId(1)).toBe('OWN-001');
    expect(ownRuleId(42)).toBe('OWN-042');
    expect(ownRuleId(1234)).toBe('OWN-1234');
    expect(
      ruleSchema.safeParse({ ...ok(FORMS.terms_reachable), id: ownRuleId(1234) }).success,
    ).toBe(true);
  });
});
