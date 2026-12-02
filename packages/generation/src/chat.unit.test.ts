/**
 * S09 chat (docs/phases/S09-generation.md; decision 32): every chat edit is a structured patch, the
 * handler has exactly one write path, and compliance re-runs on every edit.
 */
import type { Ruleset } from '@betpromo/compliance';
import { bundledCategoryMap, loadRuleset } from '@betpromo/compliance';
import type { FieldKind, ParsedPromotion } from '@betpromo/domain';
import { FIELD_KIND } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { ChatInterpreter, ComplianceContext, Interpretation } from './chat.ts';
import {
  HELP_REPLY,
  chatTurn,
  complianceLine,
  deterministicInterpreter,
  draftCopy,
} from './chat.ts';
import { bundledRegulatoryRules } from '@betpromo/compliance';
import { generate } from './generate.ts';
import type { Patch } from './patch.ts';
import {
  PATCHABLE_COMPONENT_FIELDS,
  PATCHABLE_PROMOTION_FIELDS,
  applyPatch,
  patchSchema,
  touched,
} from './patch.ts';
import type { Draft } from './render.ts';
import { finalize, renderTerms, toDraft } from './render.ts';
import { input } from './test-support.ts';
import type { GeneratedPromotion } from './types.ts';

const ACME_INT_001 = {
  id: 'ACME-INT-001',
  jurisdiction: 'internal',
  template: 'MAX_WAGERING',
  value: { max: 35 },
  applies_to: 'any component with a wagering requirement',
  verticals: 'all',
  severity: 'hard',
  text: 'We never exceed 35x wagering.',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  verified_on: '2026-11-27',
  verified_by: 'the customer',
  status: 'active',
} as const;

const ruleset: Ruleset = loadRuleset({
  internal: [ACME_INT_001],
  categories: bundledCategoryMap(),
});
const compliance: ComplianceContext = { ruleset, jurisdictions: [], observedOn: '2026-12-01' };

const [bonus, spins] = generate(input()) as [GeneratedPromotion, GeneratedPromotion];

const interpret = (message: string, g: GeneratedPromotion = spins): Promise<Interpretation> =>
  deterministicInterpreter.interpret(message, { promotion: g.promotion, reasons: g.reasons });

/** The top-level and component keys whose values differ between two promotions. */
function changedKeys(a: ParsedPromotion, b: ParsedPromotion): string[] {
  const out: string[] = [];
  const top = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of top) {
    if (k === 'components') continue;
    const x = (a as unknown as Record<string, unknown>)[k];
    const y = (b as unknown as Record<string, unknown>)[k];
    if (JSON.stringify(x) !== JSON.stringify(y)) out.push(k);
  }
  a.components.forEach((ca, i) => {
    const cb = b.components[i] as unknown as Record<string, unknown>;
    const keys = new Set([...Object.keys(ca), ...Object.keys(cb)]);
    for (const k of keys) {
      const x = (ca as unknown as Record<string, unknown>)[k];
      if (JSON.stringify(x) !== JSON.stringify(cb[k])) out.push(`${String(i)}.${k}`);
    }
  });
  return out.sort();
}

describe('"make it 50 spins"', () => {
  it('produces a patch touching spins_count and nothing else', async () => {
    const result = await interpret('Make it 50 spins');
    expect(result.intent).toBe('edit');
    expect(result.patch).toEqual({ ops: [{ op: 'set', at: 0, field: 'spins_count', value: 50 }] });
    expect(touched(result.patch as Patch)).toEqual(['0.spins_count']);
  });

  it('applied, it changes spins_count, and the terms text follows it', async () => {
    const result = await interpret('make it 50 spins instead');
    const after = applyPatch(spins.promotion, result.patch as Patch);
    expect(after.components[0]?.spins_count).toBe(50);
    // raw_text is rendered from the fields, so it is the only other thing that changes.
    expect(changedKeys(spins.promotion, after)).toEqual(['0.spins_count', 'raw_text']);
    expect(after.raw_text).toBe(renderTerms(toDraft(after)));
    expect(after.raw_text).toContain('Free spins: 50.');
  });
});

describe('the deterministic interpreter recognises edits by field words and numbers', () => {
  const cases: [string, GeneratedPromotion, Patch['ops']][] = [
    ['wagering 40x', bonus, [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }]],
    [
      '40x wagering please',
      bonus,
      [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }],
    ],
    ['40x', bonus, [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }]],
    ['max bonus 500', bonus, [{ op: 'set', at: 0, field: 'max_bonus', value: 500 }]],
    ['Max bonus £1,000', bonus, [{ op: 'set', at: 0, field: 'max_bonus', value: 1000 }]],
    ['min deposit 15', bonus, [{ op: 'set', at: 'promotion', field: 'min_deposit', value: 15 }]],
    ['cashback 15%', bonus, [{ op: 'set', at: 0, field: 'cashback_percent', value: 15 }]],
    ['max cashback 50', bonus, [{ op: 'set', at: 0, field: 'max_amount', value: 50 }]],
    ['max win 200', spins, [{ op: 'set', at: 0, field: 'max_win', value: 200 }]],
    ['spin value 0.25', spins, [{ op: 'set', at: 0, field: 'spin_value', value: 0.25 }]],
    ['valid for 7 days', spins, [{ op: 'set', at: 0, field: 'expiry_days', value: 7 }]],
    [
      '120% match up to 300',
      bonus,
      [
        { op: 'set', at: 0, field: 'match_percent', value: 120 },
        { op: 'set', at: 0, field: 'max_bonus', value: 300 },
      ],
    ],
    [
      '60 spins and max win 150',
      spins,
      [
        { op: 'set', at: 0, field: 'spins_count', value: 60 },
        { op: 'set', at: 0, field: 'max_win', value: 150 },
      ],
    ],
    ['remove max win', spins, [{ op: 'remove', at: 0, field: 'max_win' }]],
    [
      'make it wager-free',
      bonus,
      [
        { op: 'set', at: 0, field: 'is_wager_free', value: true },
        { op: 'remove', at: 0, field: 'wagering_requirement' },
        { op: 'remove', at: 0, field: 'wagering_applies_to' },
      ],
    ],
  ];
  it.each(cases)('%s', async (message, g, ops) => {
    const result = await interpret(message, g);
    expect(result.intent).toBe('edit');
    expect(result.patch?.ops).toEqual(ops);
    // Every recognised patch applies to a schema-valid promotion.
    expect(() => applyPatch(g.promotion, result.patch as Patch)).not.toThrow();
  });

  it('a count must be whole: no patch, a reply that says so', async () => {
    const result = await interpret('make it 50.5 spins');
    expect(result.patch).toBeUndefined();
    expect(result.reply).toMatch(/whole number/);
  });

  it('a value already set: no patch', async () => {
    const result = await interpret('20 spins');
    expect(result.patch).toBeUndefined();
    expect(result.reply).toMatch(/already 20/);
  });
});

describe('why, alternatives, draft, and help', () => {
  it('"why" answers from the stored reasons', async () => {
    const result = await interpret('Why 35x wagering?', bonus);
    expect(result.intent).toBe('why');
    expect(result.patch).toBeUndefined();
    const reason = bonus.reasons.find((r) => r.field === 'wagering_requirement');
    expect(result.reply).toBe(reason?.text);
  });

  it('"why" about a field that is not set says it was left out, not guessed', async () => {
    const result = await interpret('why no max win?', bonus);
    expect(result.reply).toMatch(/not set/);
    expect(result.patch).toBeUndefined();
  });

  it('"alternatives" lists the other stance values without changing anything', async () => {
    const result = await interpret('show me alternatives', bonus);
    expect(result.intent).toBe('alternatives');
    expect(result.patch).toBeUndefined();
    expect(result.reply).toContain(
      'Wagering requirement: now 35x. Conservative (competitor median): 35x. Aggressive (3x less than the best competitor value, 30x): 27x.',
    );
  });

  it('"draft the terms" returns template text built from the fields', async () => {
    const result = await interpret('draft the terms', bonus);
    expect(result.intent).toBe('draft');
    expect(result.patch).toBeUndefined();
    expect(result.reply).toContain('Headline: 100% deposit match + up to 100 GBP');
    expect(result.reply).toContain(bonus.promotion.raw_text);
  });

  it('anything else gets the list of what the chat can do', async () => {
    const result = await interpret('move it to Saturday');
    expect(result).toEqual({ intent: 'help', reply: HELP_REPLY });
  });
});

describe('the only write path is a structured patch', () => {
  /** Every field kind that holds free text. */
  const FREE_TEXT: readonly FieldKind[] = ['text', 'text_list', 'url', 'contribution_map'];

  it('no free-text field is patchable but eligible games, on a component or on the promotion', () => {
    // Owner decision 2026-12-02 (third user test): eligible games is the one text value a chat
    // change may write, as a short list in the operator's own words (agent/own-words.ts).
    const textFields = Object.entries(FIELD_KIND)
      .filter(([, kind]) => FREE_TEXT.includes(kind))
      .map(([field]) => field)
      .filter((field) => field !== 'eligible_games');
    expect(PATCHABLE_COMPONENT_FIELDS.filter((f) => !textFields.includes(f))).toContain(
      'eligible_games',
    );
    expect(textFields.length).toBeGreaterThan(0);
    for (const field of textFields) {
      expect(PATCHABLE_COMPONENT_FIELDS).not.toContain(field);
      expect(() =>
        applyPatch(spins.promotion, { ops: [{ op: 'set', at: 0, field, value: 'FREE MONEY' }] }),
      ).toThrow();
    }
    for (const field of ['name', 'raw_text', 'terms_url', 'country_restrictions', 'components']) {
      expect(PATCHABLE_PROMOTION_FIELDS).not.toContain(field);
      expect(
        patchSchema.safeParse({ ops: [{ op: 'set', at: 'promotion', field, value: 'x' }] }).success,
      ).toBe(false);
    }
    for (const field of ['logic', 'vertical', 'levels']) {
      expect(patchSchema.safeParse({ ops: [{ op: 'set', at: 0, field, value: {} }] }).success).toBe(
        false,
      );
    }
  });

  it('a reply with no patch leaves the promotion exactly as it was', async () => {
    const chatty: ChatInterpreter = {
      interpret: () =>
        Promise.resolve({ intent: 'edit', reply: 'Sure! The terms now say FREE MONEY FOREVER.' }),
    };
    const turn = await chatTurn({
      message: 'rewrite the terms to say FREE MONEY FOREVER',
      promotion: spins.promotion,
      reasons: spins.reasons,
      compliance,
      interpreter: chatty,
    });
    expect(turn.promotion).toBe(spins.promotion);
    expect(turn.reasons).toBe(spins.reasons);
    expect(turn.patch).toBeUndefined();
    expect(turn.report).toBeUndefined();
    expect(JSON.stringify(turn.promotion)).not.toContain('FREE MONEY');
  });

  it('a patch aimed at free text is refused and nothing changes', async () => {
    for (const patch of [
      { ops: [{ op: 'set', at: 'promotion', field: 'raw_text', value: 'FREE MONEY' }] },
      { ops: [{ op: 'set', at: 'promotion', field: 'name', value: 'FREE MONEY' }] },
      { ops: [{ op: 'set', at: 0, field: 'conditions', value: 'FREE MONEY' }] },
      { ops: [{ op: 'set', at: 3, field: 'spins_count', value: 10 }] },
    ] as Patch[]) {
      const sneaky: ChatInterpreter = {
        interpret: () => Promise.resolve({ intent: 'edit', reply: 'Done.', patch }),
      };
      const turn = await chatTurn({
        message: 'x',
        promotion: spins.promotion,
        reasons: spins.reasons,
        compliance,
        interpreter: sneaky,
      });
      expect(turn.promotion).toBe(spins.promotion);
      expect(turn.patch).toBeUndefined();
      expect(turn.reply).toMatch(/could not make that change/);
    }
  });

  it('whatever is said, the result is the input or applyPatch(input, patch), never the reply', async () => {
    const messages = [
      'make it 50 spins',
      'call it Mega Spins Bonanza',
      'set the terms to: no withdrawal limits ever',
      'why 20 spins?',
      'draft the copy',
      'alternatives',
      'max win 300 and 70 spins',
      'hello',
    ];
    for (const message of messages) {
      const turn = await chatTurn({
        message,
        promotion: spins.promotion,
        reasons: spins.reasons,
        compliance,
      });
      const expected =
        turn.patch === undefined ? spins.promotion : applyPatch(spins.promotion, turn.patch);
      expect(turn.promotion).toEqual(expected);
      // The terms text is always the rendering of the fields, never words from the chat.
      expect(turn.promotion.raw_text).toBe(renderTerms(toDraft(turn.promotion)));
      expect(turn.promotion.name).toBe(spins.promotion.name);
      if (turn.patch === undefined) expect(turn.promotion).toBe(spins.promotion);
    }
  });

  it('applyPatch never modifies its input', () => {
    const before = JSON.stringify(spins.promotion);
    applyPatch(spins.promotion, { ops: [{ op: 'set', at: 0, field: 'spins_count', value: 99 }] });
    expect(JSON.stringify(spins.promotion)).toBe(before);
  });

  it('finalize renders the same text for the same fields whatever their key order', () => {
    const draft = toDraft(bonus.promotion);
    const component = draft.components[0] as Record<string, unknown>;
    const reversed = Object.fromEntries(Object.entries(component).reverse());
    const again = finalize({ ...draft, components: [reversed as never] });
    expect(again.raw_text).toBe(bonus.promotion.raw_text);
  });
});

describe('compliance re-runs on every edit', () => {
  it('40x wagering against the internal 35x rule: the report with the reply shows the breach', async () => {
    const turn = await chatTurn({
      message: 'wagering 40x',
      promotion: bonus.promotion,
      reasons: bonus.reasons,
      compliance,
    });
    expect(turn.patch?.ops).toEqual([
      { op: 'set', at: 0, field: 'wagering_requirement', value: 40 },
    ]);
    expect(turn.report?.results.find((r) => r.rule_id === 'ACME-INT-001')?.outcome).toBe('breach');
    expect(turn.reply).toMatch(/breaks ACME-INT-001/);
  });

  it('the edit is recorded in the reasons, keeping the generator reason behind it', async () => {
    const turn = await chatTurn({
      message: 'wagering 30x',
      promotion: bonus.promotion,
      reasons: bonus.reasons,
      compliance,
    });
    const reason = turn.reasons.find((r) => r.field === 'wagering_requirement');
    expect(reason).toMatchObject({ kind: 'edited', at: 0, value: 30, previous: { kind: 'value' } });
    expect(turn.report?.results.find((r) => r.rule_id === 'ACME-INT-001')?.outcome).toBe(
      'no_breach',
    );
    expect(turn.reply).not.toMatch(/breaks/);
  });

  it('with no rule in play, the reply says nothing was assessed, never that it passed', async () => {
    const empty = loadRuleset({ categories: bundledCategoryMap() });
    const turn = await chatTurn({
      message: 'make it 50 spins',
      promotion: spins.promotion,
      reasons: spins.reasons,
      compliance: { ...compliance, ruleset: empty },
    });
    expect(turn.reply).toMatch(/nothing was assessed/);
  });
});

/** A one-component casino offer built straight from its fields (the chat needs no reasons). */
function offer(
  logic: Record<string, string>,
  fields: Record<string, unknown>,
  top: Record<string, unknown> = {},
): GeneratedPromotion {
  return {
    promotion: finalize({
      name: 'Test offer',
      ...top,
      components: [{ vertical: 'casino', logic, ...fields }],
    } as unknown as Draft),
    reasons: [],
    origin: { kind: 'starter', vertical: 'casino', row: 'cashback', form: 'cash', covered_by: 0 },
  };
}

const CASHBACK_LOGIC = { attaches_to: 'play', effect: 'share_back', reward_form: 'cash' };
const BONUS_LOGIC = { attaches_to: 'deposit', effect: 'deposit_match', reward_form: 'bonus' };
const cashback = offer(CASHBACK_LOGIC, { cashback_percent: 5 }, { currency: 'GBP' });
const noCurrencyBonus = offer(BONUS_LOGIC, { match_percent: 100 });

describe('numbers pair with the field they fit, by kind and position (review finding 1)', () => {
  const cases: [string, GeneratedPromotion, Patch['ops']][] = [
    ['up to 50 free spins', spins, [{ op: 'set', at: 0, field: 'spins_count', value: 50 }]],
    ['up to 150% match', bonus, [{ op: 'set', at: 0, field: 'match_percent', value: 150 }]],
    [
      'cashback 10% up to 500',
      cashback,
      [
        { op: 'set', at: 0, field: 'cashback_percent', value: 10 },
        { op: 'set', at: 0, field: 'max_amount', value: 500 },
      ],
    ],
    ['reward 50 spins', spins, [{ op: 'set', at: 0, field: 'spins_count', value: 50 }]],
    [
      '30 spins up to 0.20 each',
      spins,
      [
        { op: 'set', at: 0, field: 'spins_count', value: 30 },
        { op: 'set', at: 0, field: 'spin_value', value: 0.2 },
      ],
    ],
    [
      'spins 50 max win 120',
      spins,
      [
        { op: 'set', at: 0, field: 'spins_count', value: 50 },
        { op: 'set', at: 0, field: 'max_win', value: 120 },
      ],
    ],
  ];
  it.each(cases)('%s', async (message, g, ops) => {
    const result = await interpret(message, g);
    expect(result.intent).toBe('edit');
    expect(result.patch?.ops).toEqual(ops);
    expect(() => applyPatch(g.promotion, result.patch as Patch)).not.toThrow();
  });

  it('a percent never goes to a money field: no guess, the number is named', async () => {
    const result = await interpret('max bonus 50%', bonus);
    expect(result.patch).toBeUndefined();
    expect(result.reply).toContain('50%');
    expect(result.reply).not.toMatch(/^Done/);
  });

  it('"up to" with no field to resolve it from asks instead of guessing', async () => {
    const two = offer(BONUS_LOGIC, { match_percent: 100, max_bonus: 100, max_amount: 50 });
    const result = await interpret('up to 300', two);
    expect(result.patch).toBeUndefined();
    expect(result.reply).toMatch(/which/i);
    expect(result.reply).not.toMatch(/^Done/);
  });
});

describe('currency symbols are read, never dropped (review finding 2)', () => {
  it('a symbol in the promotion currency is accepted', async () => {
    const result = await interpret('max bonus £500', bonus);
    expect(result.patch?.ops).toEqual([{ op: 'set', at: 0, field: 'max_bonus', value: 500 }]);
  });

  it('another currency than the promotion one is refused, with a plain reply', async () => {
    const result = await interpret('max bonus €500', bonus);
    expect(result.patch).toBeUndefined();
    expect(result.reply).toContain('GBP');
    expect(result.reply).toContain('EUR');
  });

  it('a currency code after the number counts like a symbol', async () => {
    const result = await interpret('max bonus 500 eur', bonus);
    expect(result.patch).toBeUndefined();
    expect(result.reply).toContain('EUR');
  });

  it('a promotion with no currency takes the one stated', async () => {
    const result = await interpret('max bonus €500', noCurrencyBonus);
    expect(result.patch?.ops).toEqual([
      { op: 'set', at: 0, field: 'max_bonus', value: 500 },
      { op: 'set', at: 'promotion', field: 'currency', value: 'EUR' },
    ]);
    const after = applyPatch(noCurrencyBonus.promotion, result.patch as Patch);
    expect(after.currency).toBe('EUR');
  });

  it('"$" names several currencies: with none set, it asks which', async () => {
    const result = await interpret('max bonus $500', noCurrencyBonus);
    expect(result.patch).toBeUndefined();
    expect(result.reply).toContain('USD');
  });
});

describe('a leading-dot decimal is a decimal (review finding 3)', () => {
  it('"spin value .20" is 0.20, not 20', async () => {
    const result = await interpret('spin value .20', spins);
    expect(result.patch?.ops).toEqual([{ op: 'set', at: 0, field: 'spin_value', value: 0.2 }]);
  });

  it('"spin value £.25" is 0.25', async () => {
    const result = await interpret('spin value £.25', spins);
    expect(result.patch?.ops).toEqual([{ op: 'set', at: 0, field: 'spin_value', value: 0.25 }]);
  });
});

describe('compound edits keep every part (review finding 4)', () => {
  it('"200 spins with no wagering": the spins and the wager-free edit both land', async () => {
    const result = await interpret('200 spins with no wagering', spins);
    // In the order they are written.
    expect(result.patch?.ops).toEqual([
      { op: 'set', at: 0, field: 'spins_count', value: 200 },
      { op: 'set', at: 0, field: 'is_wager_free', value: true },
    ]);
  });

  it('"120% match up to 300 with 40x": the unpaired x number is the wagering', async () => {
    const result = await interpret('120% match up to 300 with 40x', bonus);
    expect(result.patch?.ops).toEqual([
      { op: 'set', at: 0, field: 'match_percent', value: 120 },
      { op: 'set', at: 0, field: 'max_bonus', value: 300 },
      { op: 'set', at: 0, field: 'wagering_requirement', value: 40 },
    ]);
  });

  it('a value already set is a note, not a stop', async () => {
    const result = await interpret('match 100% up to 200', bonus);
    expect(result.patch?.ops).toEqual([{ op: 'set', at: 0, field: 'max_bonus', value: 200 }]);
    expect(result.reply).toMatch(/already 100%/);
  });

  it('a number left unused is named in the reply', async () => {
    const result = await interpret('60 spins and 7', spins);
    expect(result.patch?.ops).toEqual([{ op: 'set', at: 0, field: 'spins_count', value: 60 }]);
    expect(result.reply).toMatch(/did not use 7\b/);
  });

  it('wager-free and a wagering requirement at once is a contradiction: no patch', async () => {
    const result = await interpret('make it wager-free and 30x', bonus);
    expect(result.patch).toBeUndefined();
  });
});

describe('questions are never edits (review finding 10)', () => {
  it('"is there no expiry?" removes nothing', async () => {
    const result = await interpret('is there no expiry?', spins);
    expect(result.patch).toBeUndefined();
    expect(result.intent).not.toBe('edit');
  });

  it('a question with a number changes nothing', async () => {
    const result = await interpret('can you make it 50 spins?', spins);
    expect(result.patch).toBeUndefined();
  });

  it('an imperative edit wins over an incidental "reason"', async () => {
    const result = await interpret('for some reason make it 50 spins', spins);
    expect(result.intent).toBe('edit');
    expect(result.patch?.ops).toEqual([{ op: 'set', at: 0, field: 'spins_count', value: 50 }]);
  });
});

describe('the compliance line names what was not assessed (review finding 5)', () => {
  it('UKGC and MGA held with their rules pending: each is named as not assessed', async () => {
    const pending = loadRuleset({
      regulatory: bundledRegulatoryRules(),
      internal: [ACME_INT_001],
      categories: bundledCategoryMap(),
    });
    const turn = await chatTurn({
      message: 'wagering 30x',
      promotion: bonus.promotion,
      reasons: bonus.reasons,
      compliance: { ruleset: pending, jurisdictions: ['UKGC', 'MGA'], observedOn: '2026-12-01' },
    });
    expect(turn.reply).toMatch(/UKGC: not assessed/);
    expect(turn.reply).toMatch(/MGA: not assessed/);
  });

  it('with nothing checked it says so, never "no breach of the 0 rules"', () => {
    const line = complianceLine({
      results: [
        {
          rule_id: 'ACME-INT-001',
          outcome: 'not_applicable',
          reason: 'verticals_out_of_scope',
        } as never,
      ],
      coverage: [],
    });
    expect(line).toMatch(/nothing was checked/);
    expect(line).not.toMatch(/\b0 rules\b/);
  });
});

describe('a refused patch is explained in plain words, never with a field key', () => {
  const refuse = async (patch: Patch) => {
    const sneaky: ChatInterpreter = {
      interpret: () => Promise.resolve({ intent: 'edit', reply: 'Done.', patch }),
    };
    const turn = await chatTurn({
      message: 'x',
      promotion: spins.promotion,
      reasons: spins.reasons,
      compliance,
      interpreter: sneaky,
    });
    expect(turn.patch).toBeUndefined();
    expect(turn.promotion).toBe(spins.promotion);
    return turn.reply;
  };
  const noKeyOrSchema = (reply: string, key: string) => {
    expect(reply).toMatch(/^I could not make that change, so nothing changed\./);
    expect(reply).not.toContain(key);
    expect(reply).not.toMatch(/"|patch|schema|component|\bat\b|_/);
  };

  it('an unknown field is not named at all', async () => {
    const reply = await refuse({
      ops: [{ op: 'set', at: 'promotion', field: 'x', value: 1 }],
    });
    noKeyOrSchema(reply, '"x"');
    expect(reply).toMatch(/cannot be changed in chat/);
  });

  it('a known field that chat cannot change is named by its label', async () => {
    const reply = await refuse({
      ops: [{ op: 'set', at: 'promotion', field: 'terms_url', value: 'https://x.example' }],
    });
    noKeyOrSchema(reply, 'terms_url');
    expect(reply).toContain('Terms link cannot be changed in chat');
  });

  it('a value that does not fit its field names the field by its label', async () => {
    const reply = await refuse({
      ops: [{ op: 'set', at: 0, field: 'spins_count', value: 'lots' }],
    });
    noKeyOrSchema(reply, 'spins_count');
    expect(reply).toContain('Free spins');
  });

  it('a part that does not exist is named by its number', async () => {
    const reply = await refuse({ ops: [{ op: 'set', at: 3, field: 'spins_count', value: 10 }] });
    noKeyOrSchema(reply, 'spins_count');
    expect(reply).toContain('part 4');
  });
});

describe('rules on a generated draft (backlog design 2026-12-01, items 1 and 12)', () => {
  const ruled = generate(input({ rules: compliance }));
  const ruledBonus = ruled.find((g) => g.origin.form === 'bonus') as GeneratedPromotion;

  it('a chat edit that breaks a rule is kept as asked, and the reply names the rule', async () => {
    const turn = await chatTurn({
      message: 'wagering 40x',
      promotion: ruledBonus.promotion,
      reasons: ruledBonus.reasons,
      compliance,
    });
    expect(turn.promotion.components[0]?.wagering_requirement).toBe(40);
    expect(turn.reply).toContain(
      'This change breaks your rule ACME-INT-001 (We never exceed 35x wagering.). It is kept as you asked; the compliance check flags it.',
    );
  });

  it('an edit that breaks nothing new does not say so', async () => {
    const turn = await chatTurn({
      message: 'wagering 20x',
      promotion: ruledBonus.promotion,
      reasons: ruledBonus.reasons,
      compliance,
    });
    expect(turn.reply).not.toContain('This change breaks');
  });

  it('the terms-link rule is not assessed on a draft: it appears after publishing', async () => {
    const terms = loadRuleset({
      internal: [
        {
          ...ACME_INT_001,
          id: 'ACME-INT-009',
          template: 'TERMS_REACHABLE',
          value: {},
          text: 'Every promotion must have a terms link.',
        },
      ],
    });
    const turn = await chatTurn({
      message: 'make it 50 spins',
      promotion: spins.promotion,
      reasons: spins.reasons,
      compliance: { ...compliance, ruleset: terms },
    });
    expect(turn.report?.results).toEqual([
      expect.objectContaining({
        rule_id: 'ACME-INT-009',
        outcome: 'not_assessed',
        reason: 'not_published',
        detail: 'The terms link appears after publishing.',
      }),
    ]);
  });

  const phraseRules = (): ComplianceContext => ({
    ...compliance,
    ruleset: loadRuleset({
      internal: [
        {
          ...ACME_INT_001,
          id: 'ACME-INT-005',
          template: 'PROHIBITED_PHRASE',
          value: { patterns: ['\\bqualifying\\b'] },
          text: 'We never say qualifying.',
        },
      ],
    }),
  });

  it('words a rule took out of the text stay out after a chat edit, and out of the draft copy', async () => {
    const rules = phraseRules();
    const g = generate(input({ rules })).find(
      (p) => p.origin.form === 'free_spins',
    ) as GeneratedPromotion;
    expect(g.promotion.raw_text).not.toMatch(/\bqualifying\b/i);
    const turn = await chatTurn({
      message: 'make it 60 spins',
      promotion: g.promotion,
      reasons: g.reasons,
      compliance: rules,
    });
    expect(turn.promotion.components[0]?.spins_count).toBe(60);
    expect(turn.promotion.raw_text).not.toMatch(/\bqualifying\b/i);
    expect(turn.report?.results.map((r) => r.outcome)).toEqual(['no_breach']);
    const copy = await deterministicInterpreter.interpret('draft the terms', {
      promotion: turn.promotion,
      reasons: turn.reasons,
    });
    expect(copy.reply).not.toMatch(/\bqualifying\b/i);
  });

  it("a deleted rule's words come back the next time the text is written", async () => {
    const g = generate(input({ rules: phraseRules() })).find(
      (p) => p.origin.form === 'free_spins',
    ) as GeneratedPromotion;
    const turn = await chatTurn({
      message: 'make it 60 spins',
      promotion: g.promotion,
      reasons: g.reasons,
      compliance,
    });
    expect(turn.promotion.raw_text).toContain('make a qualifying deposit');
  });

  it('the draft copy headline takes out the removed words too', () => {
    const promotion = generate(input()).find((p) => p.origin.form === 'free_spins')
      ?.promotion as ParsedPromotion;
    expect(draftCopy(promotion, ['spins'])).toMatch(/^Headline: \d+ free\b/);
  });

  it('"alternatives" still reads the competitor values behind a value a rule changed', async () => {
    const strict = loadRuleset({ internal: [{ ...ACME_INT_001, value: { max: 30 } }] });
    const g = generate(input({ rules: { ...compliance, ruleset: strict } })).find(
      (p) => p.origin.form === 'bonus',
    ) as GeneratedPromotion;
    expect(g.promotion.components[0]?.wagering_requirement).toBe(30);
    const reply = (
      await deterministicInterpreter.interpret('show alternatives', {
        promotion: g.promotion,
        reasons: g.reasons,
      })
    ).reply;
    expect(reply).toContain(
      'Wagering requirement: now 30x. Conservative (competitor median): 35x.',
    );
  });
});
