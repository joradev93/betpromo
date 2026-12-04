/** The chat tools: their schemas, input checks and the patch trial (Task 3, S10g). */
import type { Ruleset } from '@betpromo/compliance';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from '@betpromo/compliance';
import { describe, expect, it } from 'vitest';
import type { ComplianceContext } from '../chat.ts';
import type { Patch } from '../patch.ts';
import { generate } from '../generate.ts';
import { touched } from '../patch.ts';
import { input } from '../test-support.ts';
import type { GeneratedPromotion } from '../types.ts';
import { moneyOf } from './money.ts';
import { CHAT_TOOLS, TOOL_NAMES, outcomeText, parseToolInput, tryPatch } from './tools.ts';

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

describe('CHAT_TOOLS', () => {
  it('lists the seven tools with additionalProperties false', () => {
    expect(CHAT_TOOLS.map((t) => t.name)).toEqual([
      TOOL_NAMES.propose,
      TOOL_NAMES.check,
      TOOL_NAMES.draft,
      TOOL_NAMES.ask,
      TOOL_NAMES.create,
      TOOL_NAMES.list,
      TOOL_NAMES.get,
    ]);
    for (const tool of CHAT_TOOLS) {
      expect(tool.input_schema['additionalProperties']).toBe(false);
      const props = Object.keys(tool.input_schema['properties'] as object);
      expect(tool.input_schema['required']).toEqual(props);
    }
  });
});

describe('CHAT_TOOLS schema keywords', () => {
  const ALLOWED = new Set([
    'type',
    'enum',
    'anyOf',
    'properties',
    'required',
    'additionalProperties',
    'items',
    'description',
    'minItems',
  ]);
  const walk = (node: unknown, path: string, bad: string[]): void => {
    if (Array.isArray(node)) {
      node.forEach((n, i) => walk(n, `${path}[${String(i)}]`, bad));
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'properties') {
        for (const [name, sub] of Object.entries(value as object))
          walk(sub, `${path}.${name}`, bad);
        continue;
      }
      if (!ALLOWED.has(key)) bad.push(`${path}.${key}`);
      if (key === 'minItems' && value !== 0 && value !== 1)
        bad.push(`${path}.minItems=${String(value)}`);
      if (key === 'type' && typeof value !== 'string') bad.push(`${path}.type is not a string`);
      if (key !== 'enum' && key !== 'required') walk(value, `${path}.${key}`, bad);
    }
  };

  it('uses only keywords Anthropic strict tools accept', () => {
    const bad: string[] = [];
    for (const tool of CHAT_TOOLS) walk(tool.input_schema, tool.name, bad);
    expect(bad).toEqual([]);
  });

  // The three change tools carry the patch with its level operations; as strict tools their
  // grammar was too large for the API (a 400 on every call, 2026-12-04). Their input is checked by
  // `parseToolInput` instead; the other tools stay strict.
  it('sends the change tools without strict mode and the rest strict', () => {
    const loose: readonly string[] = [TOOL_NAMES.propose, TOOL_NAMES.check, TOOL_NAMES.create];
    for (const tool of CHAT_TOOLS) expect(tool.strict).toBe(!loose.includes(tool.name));
  });

  // A free-form object (`{ type: 'object' }` alone) is refused by the API in strict mode with a 400,
  // and every chat call fails before the model runs (2026-12-04, the level ops' `values`).
  it('closes every object with additionalProperties false', () => {
    const open: string[] = [];
    const objects = (node: unknown, path: string): void => {
      if (Array.isArray(node)) {
        node.forEach((n, i) => objects(n, `${path}[${String(i)}]`));
        return;
      }
      if (typeof node !== 'object' || node === null) return;
      const schema = node as Record<string, unknown>;
      if (schema['type'] === 'object' && schema['additionalProperties'] !== false) open.push(path);
      for (const [key, value] of Object.entries(schema)) {
        if (key === 'enum' || key === 'required') continue;
        objects(value, `${path}.${key}`);
      }
    };
    for (const tool of CHAT_TOOLS) objects(tool.input_schema, tool.name);
    expect(open).toEqual([]);
  });
});

describe('parseToolInput: level values as field and value pairs', () => {
  it('turns add_level pairs into the level values', () => {
    const read = parseToolInput(TOOL_NAMES.propose, {
      patch: {
        ops: [
          {
            op: 'add_level',
            at: 0,
            condition: 'Deposit 4',
            values: [
              { field: 'match_percent', value: 200 },
              { field: 'max_bonus', value: 50000 },
            ],
          },
        ],
      },
      summary: 'Add a fourth deposit',
    });
    expect(read).toMatchObject({
      ok: true,
      value: {
        patch: {
          ops: [
            {
              op: 'add_level',
              at: 0,
              condition: 'Deposit 4',
              values: { match_percent: 200, max_bonus: 50000 },
            },
          ],
        },
      },
    });
  });

  it('turns set_levels pairs into each level values', () => {
    const read = parseToolInput(TOOL_NAMES.check, {
      patch: {
        ops: [
          {
            op: 'set_levels',
            at: 0,
            levels: [
              { condition: 'Deposit 1', values: [{ field: 'match_percent', value: 100 }] },
              { condition: 'Deposit 2', values: [{ field: 'match_percent', value: 50 }] },
            ],
          },
        ],
      },
    });
    expect(read).toMatchObject({
      ok: true,
      value: {
        patch: {
          ops: [
            {
              op: 'set_levels',
              at: 0,
              levels: [
                { condition: 'Deposit 1', values: { match_percent: 100 } },
                { condition: 'Deposit 2', values: { match_percent: 50 } },
              ],
            },
          ],
        },
      },
    });
  });
});

describe('parseToolInput: the promotion lookups (spec §3a)', () => {
  it('reads list_promotions with a source', () => {
    expect(parseToolInput('list_promotions', { source: 'own' })).toEqual({
      ok: true,
      value: { tool: 'list_promotions', source: 'own' },
    });
  });

  it('refuses list_promotions with an unknown source or an extra key', () => {
    expect(parseToolInput('list_promotions', { source: 'competitors' }).ok).toBe(false);
    expect(parseToolInput('list_promotions', { source: 'all', limit: 5 }).ok).toBe(false);
  });

  it('reads get_promotion with a ref and refuses an empty one', () => {
    expect(parseToolInput('get_promotion', { ref: 'own:p-1' })).toEqual({
      ok: true,
      value: { tool: 'get_promotion', ref: 'own:p-1' },
    });
    expect(parseToolInput('get_promotion', { ref: ' ' }).ok).toBe(false);
  });
});

describe('parseToolInput', () => {
  const setSpins = { op: 'set', at: 0, field: 'spins_count', value: 50 };

  it('propose_change input "set 0.spins_count 50" parses to a Patch touching only 0.spins_count', () => {
    const r = parseToolInput('propose_change', { patch: { ops: [setSpins] }, summary: '50 spins' });
    expect(r.ok).toBe(true);
    if (!r.ok || r.value.tool !== 'propose_change') throw new Error('expected propose_change');
    expect(touched(r.value.patch)).toEqual(['0.spins_count']);
    expect(r.value.summary).toBe('50 spins');
  });

  it('a remove drops any value the model sent with it', () => {
    const r = parseToolInput('check_change', {
      patch: { ops: [{ op: 'remove', at: 0, field: 'max_win', value: null }] },
    });
    expect(r.ok && r.value.tool === 'check_change' && r.value.patch.ops).toEqual([
      { op: 'remove', at: 0, field: 'max_win' },
    ]);
  });

  it('an unknown field is refused with whyRefused text and no promotion', () => {
    const r = parseToolInput('propose_change', {
      patch: { ops: [{ op: 'set', at: 0, field: 'name', value: 'Free money' }] },
      summary: 'x',
    });
    expect(r).toEqual({ ok: false, message: 'Name cannot be changed in chat.' });
  });

  it('a value of the wrong kind is refused', () => {
    const r = parseToolInput('check_change', {
      patch: { ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 'lots' }] },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toMatch(/cannot be used/);
      expect(r.message).not.toMatch(/wagering_requirement/);
    }
  });

  it('a bad shape names the first problem', () => {
    const r = parseToolInput('check_change', {
      patch: { ops: [{ op: 'set', at: -1, field: 'spins_count', value: 5 }] },
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/at patch\.ops\.0\.at/);
  });

  it('a draft needs a known kind and text; an unknown tool is refused', () => {
    expect(parseToolInput('draft_text', { kind: 'copy', text: 'Spin and win.' }).ok).toBe(true);
    expect(parseToolInput('draft_text', { kind: 'poem', text: 'x' }).ok).toBe(false);
    expect(parseToolInput('draft_text', { kind: 'copy', text: '  ' }).ok).toBe(false);
    expect(parseToolInput('delete_all', {}).ok).toBe(false);
  });
});

describe('tryPatch and outcomeText', () => {
  const wager = (value: number): Patch => ({
    ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value }],
  });

  it('tryPatch on a 40x wagering against a 35x own rule reports a breach of that rule id', async () => {
    const trial = await tryPatch(bonus.promotion, bonus.reasons, wager(40), compliance);
    expect(trial.ok).toBe(true);
    if (!trial.ok) return;
    expect(trial.report.results.find((r) => r.rule_id === 'ACME-INT-001')?.outcome).toBe('breach');
    const text = outcomeText(bonus.promotion, trial, compliance, true);
    expect(text).toMatch(/^Applied\./);
    expect(text).toMatch(/breaks your rule ACME-INT-001/);
  });

  it('a check-only breach says what the change would break, never "kept" or "pass"', async () => {
    const trial = await tryPatch(bonus.promotion, bonus.reasons, wager(40), compliance);
    if (!trial.ok) throw new Error('expected a trial');
    const text = outcomeText(bonus.promotion, trial, compliance, false);
    expect(text).toMatch(/^Not applied \(check only\)\./);
    expect(text).toMatch(/This change would break your rule ACME-INT-001/);
    expect(text).not.toMatch(/kept/i);
    expect(text).not.toMatch(/pass/i);
  });

  // User test, 2026-12-04: "what would one player cost at 4x?" got no answer, because the check
  // result had no money figures and the chat may not work out its own.
  it("a check result gives the money figures after the change, from the cards' model", async () => {
    const at = async (times: number) => {
      const trial = await tryPatch(bonus.promotion, bonus.reasons, wager(times), compliance);
      if (!trial.ok) throw new Error('expected a trial');
      return { trial, text: outcomeText(bonus.promotion, trial, compliance, false) };
    };
    const four = await at(4);
    expect(four.text).toContain('Money after the change');
    expect(four.text).toContain(JSON.stringify(moneyOf('change', four.trial.promotion)));
    expect(four.text).toContain('"id":"value_');
    expect(four.text).not.toEqual((await at(10)).text);
  });

  it('an applied breach says it is kept as asked, and never "pass"', async () => {
    const trial = await tryPatch(bonus.promotion, bonus.reasons, wager(40), compliance);
    if (!trial.ok) throw new Error('expected a trial');
    const text = outcomeText(bonus.promotion, trial, compliance, true);
    expect(text).toMatch(/This change breaks your rule ACME-INT-001/);
    expect(text).toMatch(/kept as you asked/);
    expect(text).not.toMatch(/pass/i);
  });

  it('a patch on a component that does not exist is refused, with no promotion', async () => {
    const patch: Patch = { ops: [{ op: 'set', at: 5, field: 'spins_count', value: 50 }] };
    const trial = await tryPatch(spins.promotion, spins.reasons, patch, compliance);
    expect(trial).toEqual({ ok: false, message: 'This promotion has no part 6.' });
  });

  it('outcomeText never contains "pass" and lists what was not assessed by id', async () => {
    const pending = loadRuleset({
      regulatory: bundledRegulatoryRules(),
      internal: [ACME_INT_001],
      categories: bundledCategoryMap(),
    });
    const ctx: ComplianceContext = {
      ruleset: pending,
      jurisdictions: ['UKGC', 'MGA'],
      observedOn: '2026-12-01',
    };
    const trial = await tryPatch(bonus.promotion, bonus.reasons, wager(30), ctx);
    if (!trial.ok) throw new Error('expected a trial');
    expect(trial.report.results.some((r) => r.outcome === 'breach')).toBe(false);
    const text = outcomeText(bonus.promotion, trial, ctx, false);
    expect(text).toMatch(/^Not applied \(check only\)\./);
    expect(text).not.toMatch(/pass/i);
    expect(text).toMatch(/UKGC: not assessed/);
    expect(text).toMatch(/MGA: not assessed/);
    for (const r of trial.report.results.filter((x) => x.outcome === 'not_assessed')) {
      expect(text).toContain(r.rule_id);
    }
  });
});

describe('the change tools accept a list of game names (owner decision 2026-12-02)', () => {
  it('lets the model send eligible games as a list, and passes it on', () => {
    const propose = CHAT_TOOLS.find((t) => t.name === 'propose_change');
    const value = JSON.stringify(propose?.input_schema);
    expect(value).toContain('{"type":"array","items":{"type":"string"}}');
    expect(
      parseToolInput('propose_change', {
        patch: {
          ops: [
            { op: 'set', at: 0, field: 'eligible_games', value: ['Slots', 'Pragmatic Play slots'] },
          ],
        },
        summary: 'Games',
      }),
    ).toMatchObject({
      ok: true,
      value: { patch: { ops: [{ value: ['Slots', 'Pragmatic Play slots'] }] } },
    });
  });
});

describe('ask_approval (owner request 2026-12-02: buttons, not "type yes")', () => {
  it('is a tool that takes the change to approve in words', () => {
    expect(CHAT_TOOLS.map((t) => t.name)).toContain('ask_approval');
    expect(parseToolInput('ask_approval', { question: 'Set eligible games to: Slots?' })).toEqual({
      ok: true,
      value: { tool: 'ask_approval', question: 'Set eligible games to: Slots?' },
    });
    expect(parseToolInput('ask_approval', { question: ' ' }).ok).toBe(false);
  });
});
