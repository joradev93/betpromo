import { activeVerticals } from '@betpromo/domain';
import type { ModelClient, ModelReply, ModelRequest } from '@betpromo/parser';
import { ITEM_PASSES } from '@betpromo/parser';
import { describe, expect, it } from 'vitest';
import { parseProse, sourcesOf } from './prose-parse.ts';
import { proseText, type DocumentText } from './prose-text.ts';

const enc = (s: string) => new TextEncoder().encode(s);

const verticals = activeVerticals(['casino']);
const usage = { input_tokens: 100, output_tokens: 50 };

const doc: DocumentText = {
  text: [
    'Welcome Bonus',
    '100% match up to 50',
    '',
    '18+. T&Cs apply.',
    '',
    'Free Spins Friday',
    '20 spins',
    '',
    '18+. T&Cs apply.',
  ].join('\n'),
  locations: [
    { page: 1, line: 1 },
    { page: 1, line: 2 },
    undefined,
    { page: 1, line: 3 },
    undefined,
    { page: 2, line: 1 },
    { page: 2, line: 2 },
    undefined,
    { page: 3, line: 1 },
  ],
};

/** A fake model that gives the same reply to every call and records the requests. */
function fake(reply: ModelReply): ModelClient & { requests: ModelRequest[] } {
  const requests: ModelRequest[] = [];
  return {
    requests,
    complete(req) {
      requests.push(req);
      return Promise.resolve(reply);
    },
  };
}

function envelope(name: string, ranges: { from: number; to: number }[]) {
  return {
    name,
    raw_lines: ranges,
    promotion_fields: '{}',
    components: [
      {
        vertical: 'casino',
        ...Object.fromEntries(
          ['attaches_to', 'earned_when', 'effect', 'reward_form'].map((q) => [
            q,
            { value: 'not_stated', evidence: '' },
          ]),
        ),
        fields: '{}',
      },
    ],
  };
}

const answer = (promotions: unknown[]): ModelReply => ({
  ok: true,
  text: JSON.stringify({ promotions }),
  stopReason: 'end_turn',
  usage,
});

const opts = (client: ModelClient) => ({
  client,
  verticals,
  capturedAt: '2026-11-27',
  filename: 'offers.pdf',
});

describe('sourcesOf', () => {
  it('lists every place a repeated line occurs, in document order', () => {
    expect(sourcesOf('18+. T&Cs apply.', doc)).toEqual([
      { page: 1, line: 3 },
      { page: 3, line: 1 },
    ]);
  });

  it('treats equal locations built with keys in a different order as one place', () => {
    const twice: DocumentText = {
      text: 'Same line\nSame line',
      locations: [
        { page: 1, line: 2 },
        { line: 2, page: 1 },
      ],
    };
    expect(sourcesOf('Same line', twice)).toEqual([{ page: 1, line: 2 }]);
  });

  it('lists one location per line, without duplicates', () => {
    expect(sourcesOf('Welcome Bonus\n100% match up to 50\nWelcome Bonus', doc)).toEqual([
      { page: 1, line: 1 },
      { page: 1, line: 2 },
    ]);
  });

  it('compares lines after normalisation and ignores blank lines', () => {
    expect(sourcesOf('Free  Spins Friday\n\n20 spins', doc)).toEqual([
      { page: 2, line: 1 },
      { page: 2, line: 2 },
    ]);
  });

  it('gives no sources when no raw_text line is a whole document line', () => {
    expect(sourcesOf('Not here', doc)).toEqual([]);
    expect(sourcesOf('Welcome\nBonus\n20', doc)).toEqual([]);
    expect(sourcesOf('', doc)).toEqual([]);
  });

  it('traces a raw_text line to a document line that starts with a "#" or "- " marker', async () => {
    const r = await proseText('txt', enc('# Welcome Bonus\n- 35x wagering\n- Max bet £5\n'));
    if (!r.ok) throw new Error(r.reason);
    expect(sourcesOf('Welcome Bonus\n35x wagering\nMax bet £5', r.doc)).toEqual([
      { line: 1 },
      { line: 2 },
      { line: 3 },
    ]);
  });
});

describe('parseProse', () => {
  it('sends the document as a file page, in two passes, and fills sources from the map', async () => {
    const client = fake(answer([envelope('Free Spins Friday', [{ from: 6, to: 7 }])]));
    const result = await parseProse(doc, opts(client));
    expect(client.requests).toHaveLength(ITEM_PASSES);
    expect(client.requests[0]?.user).toContain('Page URL: file:offers.pdf');
    expect(client.requests[0]?.user).toContain('Page title: offers.pdf');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.promotions).toHaveLength(1);
    expect(result.promotions[0]?.promotion.raw_text).toBe('Free Spins Friday\n20 spins');
    expect(result.promotions[0]?.sources).toEqual([
      { page: 2, line: 1 },
      { page: 2, line: 2 },
    ]);
  });

  it('is not read when the two readings disagree on what a promotion is (read again next time)', async () => {
    const as = (q: string, value: string) => {
      const e = envelope('Free Spins Friday', [{ from: 6, to: 7 }]);
      const c = e.components[0] as Record<string, unknown>;
      c[q] = { value, evidence: '20 spins' };
      return e;
    };
    const replies = [
      answer([as('effect', 'share_back')]),
      answer([as('reward_form', 'free_spins')]),
    ];
    const client: ModelClient = {
      complete: () => Promise.resolve(replies.shift() ?? answer([])),
    };
    const result = await parseProse(doc, opts(client));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe('the two readings disagreed on Free Spins Friday');
  });

  it('lists every occurrence of a repeated raw_text line', async () => {
    const client = fake(answer([envelope('Terms', [{ from: 4, to: 4 }])]));
    const result = await parseProse(doc, opts(client));
    expect(result.ok && result.promotions[0]?.sources).toEqual([
      { page: 1, line: 3 },
      { page: 3, line: 1 },
    ]);
  });

  it('fills sources for marker lines, whose markers the parser drops from raw_text', async () => {
    const r = await proseText('txt', enc('- Welcome Bonus\n- 35x wagering\n- Max bet £5\n'));
    if (!r.ok) throw new Error(r.reason);
    const client = fake(answer([envelope('Welcome Bonus', [{ from: 1, to: 3 }])]));
    const result = await parseProse(r.doc, opts(client));
    if (!result.ok) throw new Error(result.reason);
    expect(result.promotions[0]?.promotion.raw_text).toBe(
      'Welcome Bonus\n35x wagering\nMax bet £5',
    );
    expect(result.promotions[0]?.sources).toEqual([{ line: 1 }, { line: 2 }, { line: 3 }]);
  });

  it('is ok with an empty list when the document has no promotions', async () => {
    const result = await parseProse(doc, opts(fake(answer([]))));
    expect(result).toMatchObject({ ok: true, promotions: [] });
  });

  it('fails with the parser reason when the parse failed', async () => {
    const client = fake({ ok: false, error: 'api down' });
    const result = await parseProse(doc, opts(client));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('api down');
    expect(result.reason).toBe(result.parse.failed);
  });
});
