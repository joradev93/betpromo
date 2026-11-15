import { COMPONENT_FIELD_NAMES, LOGIC_QUESTION_NAMES } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { listPromotions } from './extract.ts';
import { buildListInstructions, listGate, listOutputJsonSchema } from './list-mode.ts';
import type { ModelClient, ModelReply, ModelRequest } from './model-client.ts';

type Node = Record<string, unknown>;

const PAGE =
  '# Promotions\n## Weekly Cashback\nGet 10% back\n## Acca Boost\n## Acca Boost\nQuick Bet';

describe('listOutputJsonSchema', () => {
  it('asks for names only: no components, logic, raw_text or values', () => {
    const promotions = (listOutputJsonSchema()['properties'] as Node)['promotions'] as Node;
    const item = promotions['items'] as Node;
    expect(item['properties']).toEqual({ name: { type: 'string' } });
    expect(item['required']).toEqual(['name']);
    expect(item['additionalProperties']).toBe(false);
  });
});

describe('buildListInstructions', () => {
  const text = buildListInstructions();

  it('says a list page only finds promotions, and what is not a promotion', () => {
    expect(text).toContain("each promotion's own page");
    expect(text).toContain('quick bet');
    expect(text).toContain('each card counts');
  });

  it('never asks a logic question or for a value field', () => {
    for (const q of LOGIC_QUESTION_NAMES) expect(text, q).not.toContain(q);
    for (const f of COMPONENT_FIELD_NAMES.filter((n) => n.includes('_'))) {
      expect(text, f).not.toMatch(new RegExp(`\\b${f}\\b`));
    }
    expect(text).not.toContain('evidence');
  });
});

describe('listGate', () => {
  it('accepts names on the page, in order, keeping repeated cards', () => {
    const { accepted, rejected } = listGate(
      [{ name: ' Weekly Cashback ' }, { name: 'Acca Boost' }, { name: 'Acca Boost' }],
      PAGE,
    );
    expect(rejected).toEqual([]);
    expect(accepted).toEqual([
      { name: 'Weekly Cashback' },
      { name: 'Acca Boost' },
      { name: 'Acca Boost' },
    ]);
  });

  it('rejects a name that is not on the page, and anything that is not a named object', () => {
    const { accepted, rejected } = listGate(
      [{ name: 'Free Bet Club' }, { name: '' }, 'Acca Boost', { name: 'Acca Boost', terms: 'x' }],
      PAGE,
    );
    expect(accepted).toEqual([]);
    expect(rejected.map((r) => r.index)).toEqual([0, 1, 2, 3]);
    expect(rejected[0]?.reasons.join(' ')).toMatch(/not found on the page/);
  });
});

describe('listPromotions', () => {
  const usage = { input_tokens: 1, output_tokens: 1 };
  const reply = (promotions: unknown[]): ModelReply => ({
    ok: true,
    stopReason: 'end_turn',
    usage,
    text: JSON.stringify({ promotions }),
  });
  const page = { text: PAGE, url: 'https://example.com/promotions', capturedAt: '2026-11-15' };

  it('sends the list instructions and schema, and returns listed promotions', async () => {
    const seen: ModelRequest[] = [];
    const client: ModelClient = {
      complete: (req) => {
        seen.push(req);
        return Promise.resolve(reply([{ name: 'Weekly Cashback' }, { name: 'Acca Boost' }]));
      },
    };
    const { promotions, report } = await listPromotions(page, { client });
    expect(promotions).toEqual([{ name: 'Weekly Cashback' }, { name: 'Acca Boost' }]);
    expect(seen[0]?.system).toBe(buildListInstructions());
    expect(seen[0]?.schema).toEqual(listOutputJsonSchema());
    expect(seen[0]?.user).toContain(PAGE);
    expect(report.repairs).toBe(0);
  });

  it('asks once for a repair, then drops what is still invalid and reports it', async () => {
    const replies = [
      reply([{ name: 'Weekly Cashback' }, { name: 'Made Up' }]),
      reply([{ name: 'Weekly Cashback' }, { name: 'Made Up' }]),
    ];
    const client: ModelClient = {
      complete: () => Promise.resolve(replies.shift() ?? reply([])),
    };
    const { promotions, report } = await listPromotions(page, { client });
    expect(promotions).toEqual([{ name: 'Weekly Cashback' }]);
    expect(report.repairs).toBe(1);
    expect(report.dropped.map((d) => d.name)).toEqual(['Made Up']);
  });
});
