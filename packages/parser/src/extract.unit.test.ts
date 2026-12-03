import { activeVerticals } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { extractPromotions } from './extract.ts';
import { numberLines } from './lines.ts';
import type { ModelClient, ModelReply, ModelRequest } from './model-client.ts';

const verticals = activeVerticals(['sports_betting', 'casino']);
const usage = { input_tokens: 100, output_tokens: 50 };

/** A fake model that answers from a script and records every request. */
function fake(replies: ModelReply[]): ModelClient & { requests: ModelRequest[] } {
  const requests: ModelRequest[] = [];
  return {
    requests,
    complete(req) {
      requests.push(req);
      const next = replies.shift();
      if (next === undefined) throw new Error('fake model: no scripted reply left');
      return Promise.resolve(next);
    },
  };
}

const ok = (promotions: unknown[], stopReason = 'end_turn'): ModelReply => ({
  ok: true,
  text: JSON.stringify({ promotions }),
  stopReason,
  usage,
});

const TEXT = '# Weekly Cashback\n- Get 10% back on net losses\n\n# Free Spins Friday\n- 20 spins';
const page = {
  text: TEXT,
  url: 'https://example.com/promotions',
  capturedAt: '2026-11-13',
  title: 'Promotions | Example',
};
const cashback = {
  name: 'Weekly Cashback',
  raw_text: 'Weekly Cashback\nGet 10% back on net losses',
  components: [{ vertical: 'sports', logic: {}, cashback_percent: 10 }],
};
const spins = {
  name: 'Free Spins Friday',
  raw_text: 'Free Spins Friday\n20 spins',
  components: [{ vertical: 'casino', logic: {}, spins_count: 20 }],
};

describe('extractPromotions', () => {
  it('reports the never-written fields the gate dropped, in page order', async () => {
    const withMechanic = {
      ...cashback,
      components: [{ ...cashback.components[0], mechanic: 'bet and get back' }],
    };
    const client = fake([ok([withMechanic, spins])]);
    const { promotions, report } = await extractPromotions(page, { client, verticals });
    expect(promotions[0]?.components[0]).not.toHaveProperty('mechanic');
    expect(report.notWritten).toEqual(['Weekly Cashback/components[0].mechanic']);
  });

  it('returns gated promotions from one call, with the page context in the request', async () => {
    const client = fake([ok([cashback, spins])]);
    const { promotions, report } = await extractPromotions(page, { client, verticals });
    expect(promotions.map((p) => p.name)).toEqual(['Weekly Cashback', 'Free Spins Friday']);
    expect(report).toMatchObject({
      chunks: 1,
      repairs: 0,
      dropped: [],
      notWritten: [],
      outOfScope: 0,
    });
    expect(report.failed).toBeUndefined();
    const req = client.requests[0];
    expect(req?.user).toContain('https://example.com/promotions');
    expect(req?.user).toContain('2026-11-13');
    expect(req?.user).toContain(numberLines(TEXT));
    expect(req?.user).toContain('Page title: Promotions | Example');
    expect(req?.maxTokens).toBe(64_000);
  });

  it('builds raw_text from the raw_lines the model gives', async () => {
    const envelope = {
      name: 'Weekly Cashback',
      raw_lines: [{ from: 1, to: 2 }],
      promotion_fields: '{}',
      components: [
        {
          vertical: 'sports',
          ...Object.fromEntries(
            ['attaches_to', 'earned_when', 'effect', 'reward_form'].map((q) => [
              q,
              { value: 'not_stated', evidence: '' },
            ]),
          ),
          fields: '{"cashback_percent": 10}',
        },
      ],
    };
    const { promotions, report } = await extractPromotions(page, {
      client: fake([ok([envelope])]),
      verticals,
    });
    expect(report.repairs).toBe(0);
    expect(promotions[0]?.raw_text).toBe('Weekly Cashback\nGet 10% back on net losses');
  });

  it('repairs once when raw_text is not verbatim, then accepts the corrected answer', async () => {
    const paraphrased = { ...cashback, raw_text: 'Weekly Cashback\nTen percent back' };
    const client = fake([ok([paraphrased, spins]), ok([cashback, spins])]);
    const { promotions, report } = await extractPromotions(page, { client, verticals });
    expect(report.repairs).toBe(1);
    expect(promotions).toHaveLength(2);
    expect(client.requests[1]?.user).toMatch(/raw_text lines not found/);
  });

  it('drops what is still wrong after the one repair, with reasons (Review Focus 2)', async () => {
    const paraphrased = { ...cashback, raw_text: 'Weekly Cashback\nTen percent back' };
    const client = fake([ok([paraphrased, spins]), ok([paraphrased, spins])]);
    const { promotions, report } = await extractPromotions(page, { client, verticals });
    expect(promotions.map((p) => p.name)).toEqual(['Free Spins Friday']);
    expect(report.dropped[0]?.name).toBe('Weekly Cashback');
    expect(client.requests).toHaveLength(2);
  });

  it('repairs an answer that is not JSON', async () => {
    const client = fake([
      { ok: true, text: '{"promotions": [', stopReason: 'end_turn', usage },
      ok([cashback]),
    ]);
    const { promotions, report } = await extractPromotions(page, { client, verticals });
    expect(report.repairs).toBe(1);
    expect(promotions).toHaveLength(1);
  });

  it('re-extracts in chunks when the answer is cut off, never using the partial one (Review Focus 3)', async () => {
    const cut: ModelReply = {
      ok: true,
      text: '{"promotions": [{"name": "Weekly',
      stopReason: 'max_tokens',
      usage,
    };
    const client = fake([cut, ok([cashback]), ok([spins])]);
    const { promotions, report } = await extractPromotions(page, { client, verticals });
    expect(promotions.map((p) => p.name)).toEqual(['Weekly Cashback', 'Free Spins Friday']);
    expect(report.chunks).toBe(2);
    expect(client.requests[2]?.user).toContain('4| # Free Spins Friday\n5| - 20 spins');
    expect(report.repairs).toBe(0);
  });

  it('splits a long page and returns all 20 promotions without duplicates', async () => {
    const blocks = Array.from({ length: 20 }, (_, i) => `# Promo ${i + 1}\n- Get ${i + 1}0% back`);
    const text = blocks.join('\n\n');
    const promoFor = (i: number) => ({
      name: `Promo ${i + 1}`,
      raw_text: `Promo ${i + 1}\nGet ${i + 1}0% back`,
      components: [{ vertical: 'sports', logic: {} }],
    });
    const client: ModelClient = {
      complete(req) {
        const found = blocks
          .map((b, i) => [b, i] as const)
          .filter(([b]) => req.user.includes(`| ${b.split('\n')[0] ?? ''}\n`))
          .map(([, i]) => promoFor(i));
        return Promise.resolve(ok(found));
      },
    };
    const { promotions, report } = await extractPromotions(
      { ...page, text },
      { client, verticals, maxChars: 200 },
    );
    expect(report.chunks).toBeGreaterThan(1);
    expect(promotions.map((p) => p.name)).toEqual(blocks.map((_, i) => `Promo ${i + 1}`));
  });

  it('marks a refusal or an API error as failed, returns nothing and does not throw (Review Focus 4)', async () => {
    const refusal = await extractPromotions(page, {
      client: fake([{ ok: true, text: '', stopReason: 'refusal', usage }]),
      verticals,
    });
    expect(refusal.promotions).toEqual([]);
    expect(refusal.report.failed).toMatch(/refusal/);

    const error = await extractPromotions(page, {
      client: fake([{ ok: false, error: 'HTTP 529 overloaded' }]),
      verticals,
    });
    expect(error.promotions).toEqual([]);
    expect(error.report.failed).toMatch(/529/);
  });

  it('records the usage of every call', async () => {
    const paraphrased = { ...cashback, raw_text: 'Weekly Cashback\nTen percent back' };
    const { report } = await extractPromotions(page, {
      client: fake([ok([paraphrased]), ok([cashback])]),
      verticals,
    });
    expect(report.usage).toHaveLength(2);
  });

  it('keeps a long single page in one request: only the answer length forces a split', async () => {
    const long = `# Big League\n${'- rule line\n'.repeat(5_000)}`;
    const client = fake([ok([])]);
    const { report } = await extractPromotions({ ...page, text: long }, { client, verticals });
    expect(long.length).toBeGreaterThan(40_000);
    expect(report.chunks).toBe(1);
    expect(client.requests).toHaveLength(1);
  });

  it('salvages a promotion that is still invalid after the repair, reporting the removal', async () => {
    const bad = { ...cashback, currency: 'pounds' };
    const client = fake([ok([bad]), ok([bad])]);
    const { promotions, report } = await extractPromotions(page, { client, verticals });
    expect(promotions.map((p) => p.name)).toEqual(['Weekly Cashback']);
    expect(promotions[0]).not.toHaveProperty('currency');
    expect(report.salvaged.join(' ')).toMatch(/currency/);
    expect(report.dropped).toEqual([]);
  });
});

describe('extractPromotions with two passes', () => {
  /** A fake model that answers each pass from its own script. */
  function byPass(
    scripts: Record<number, ModelReply[]>,
  ): ModelClient & { requests: ModelRequest[] } {
    const requests: ModelRequest[] = [];
    return {
      requests,
      complete(req) {
        requests.push(req);
        const next = scripts[req.pass ?? 1]?.shift();
        if (next === undefined) throw new Error('fake model: no scripted reply left');
        return Promise.resolve(next);
      },
    };
  }

  it('keeps only what both passes state and reports the rest', async () => {
    const withMax = { ...cashback, components: [{ ...cashback.components[0], max_amount: 100 }] };
    const client = byPass({ 1: [ok([withMax, spins])], 2: [ok([cashback])] });
    const { promotions, report } = await extractPromotions(page, {
      client,
      verticals,
      passes: 2,
      consensusFields: 'both',
    });
    expect(promotions.map((p) => p.name)).toEqual(['Weekly Cashback']);
    expect(promotions[0]?.components[0]).toMatchObject({ cashback_percent: 10 });
    expect(promotions[0]?.components[0]).not.toHaveProperty('max_amount');
    expect(report.consensusDropped).toEqual([
      'Weekly Cashback/components[0].max_amount',
      'Free Spins Friday',
    ]);
    expect(client.requests.map((r) => r.pass)).toEqual([undefined, 2]);
    expect(client.requests[0]?.user).toBe(client.requests[1]?.user);
    expect(report.chunks).toBe(2);
  });

  it('keeps every first-pass field of a paired component by default (fields "first")', async () => {
    const withMax = { ...cashback, components: [{ ...cashback.components[0], max_amount: 100 }] };
    const client = byPass({ 1: [ok([withMax, spins])], 2: [ok([cashback])] });
    const { promotions, report } = await extractPromotions(page, { client, verticals, passes: 2 });
    expect(promotions[0]?.components[0]).toMatchObject({ cashback_percent: 10, max_amount: 100 });
    expect(report.consensusDropped).toEqual(['Free Spins Friday']);
  });

  it('two-pass report carries the first pass out-of-scope count', async () => {
    const onlyCasino = activeVerticals(['casino']);
    const client = byPass({ 1: [ok([cashback, spins])], 2: [ok([spins])] });
    const { report } = await extractPromotions(page, {
      client,
      verticals: onlyCasino,
      passes: 2,
    });
    expect(report.outOfScope).toBe(1);
  });

  it('reports a promotion the passes read as different offers as unsure, and keeps the first reading', async () => {
    const asCashback = {
      ...spins,
      components: [
        { vertical: 'casino', logic: { effect: { value: 'share_back', evidence: '20 spins' } } },
      ],
    };
    const asSpins = {
      ...spins,
      components: [
        {
          vertical: 'casino',
          logic: { reward_form: { value: 'free_spins', evidence: '20 spins' } },
          spins_count: 20,
        },
      ],
    };
    const client = byPass({ 1: [ok([asCashback])], 2: [ok([asSpins])] });
    const { promotions, report } = await extractPromotions(page, { client, verticals, passes: 2 });
    expect(promotions.map((p) => p.name)).toEqual(['Free Spins Friday']);
    expect(promotions[0]?.components[0]?.logic.effect?.value).toBe('share_back');
    expect(report.failed).toBeUndefined();
    expect(report.unsure).toEqual(['Free Spins Friday']);
    expect(report.consensusDropped).toEqual([]);
  });

  it('fails the page when one pass fails: one pass alone is not a consensus', async () => {
    const client = byPass({
      1: [ok([cashback])],
      2: [{ ok: false, error: 'HTTP 529 overloaded' }],
    });
    const { promotions, report } = await extractPromotions(page, { client, verticals, passes: 2 });
    expect(promotions).toEqual([]);
    expect(report.failed).toBe('pass 2: HTTP 529 overloaded');
  });

  it('parses once by default', async () => {
    const client = fake([ok([cashback])]);
    const { report } = await extractPromotions(page, { client, verticals });
    expect(client.requests).toHaveLength(1);
    expect(report.consensusDropped).toBeUndefined();
  });
});
