import { activeVerticals, rowOf } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { classifyEndpoint, mapEndpoint } from './endpoint.ts';
import type { ModelClient, ModelReply } from './model-client.ts';

const vbet = {
  data: {
    data: [
      { id: 1094451, title: '«ՍՊՈՐՏ ՌԻԼ»', endDate: '2026-11-27 00:00:00', href: null },
      { id: 1, title: 'ԲՈՆՈՒՍ', endDate: null, href: 'https://www.vbet.am/hy/promotions/x' },
    ],
  },
};
const toto = {
  Data: [
    {
      Title: 'ՍԼՈԹ ՄՐՑԱՇԱՐ',
      Url: 'https://totogaming.am/promotion/grandioza',
      ShortDescription: '<html><body><p><span>Միացի՛ր և շահիր</span></p></body></html>',
      Categories: "<span class='js_pr_n_cats'><i class='dynamic_icon'>&#57352</i>Կազինո</span>",
      StartDate: null,
      EndDate: null,
    },
  ],
};
const adja = {
  list: [
    { title: 'Zeekr 001', description: null, route: '/Promo/bigleague' },
    {
      title: 'Turbo Start',
      description: null,
      route: 'https://sports.adjarabet.am/hy/Promo/turbo-start',
    },
  ],
};

describe('mapEndpoint', () => {
  it('maps vbet.am titles and end dates, date only', () => {
    expect(mapEndpoint('vbet.am', vbet)).toEqual([
      { name: '«ՍՊՈՐՏ ՌԻԼ»', raw_text: '«ՍՊՈՐՏ ՌԻԼ»', ends_on: '2026-11-27' },
      { name: 'ԲՈՆՈՒՍ', raw_text: 'ԲՈՆՈՒՍ', terms_url: 'https://www.vbet.am/hy/promotions/x' },
    ]);
  });

  it('maps totogaming.am with the description and category as page text', () => {
    expect(mapEndpoint('totogaming.am', toto)).toEqual([
      {
        name: 'ՍԼՈԹ ՄՐՑԱՇԱՐ',
        raw_text: 'ՍԼՈԹ ՄՐՑԱՇԱՐ\nՄիացի՛ր և շահիր\nԿազինո',
        terms_url: 'https://totogaming.am/promotion/grandioza',
      },
    ]);
  });

  it('maps adjarabet.am and makes a site-relative route absolute', () => {
    expect(mapEndpoint('adjarabet.am', adja).map((i) => i.terms_url)).toEqual([
      'https://www.adjarabet.am/Promo/bigleague',
      'https://sports.adjarabet.am/hy/Promo/turbo-start',
    ]);
  });

  it('is deterministic: 100 runs give the same result (phase test)', () => {
    const first = mapEndpoint('totogaming.am', toto);
    for (let i = 0; i < 100; i += 1) expect(mapEndpoint('totogaming.am', toto)).toEqual(first);
  });

  it('refuses an unknown domain and a response without the list', () => {
    expect(() => mapEndpoint('example.com', {})).toThrow(/no endpoint map/);
    expect(() => mapEndpoint('vbet.am', { data: {} })).toThrow(/data\.data/);
  });
});

describe('classifyEndpoint', () => {
  const verticals = activeVerticals(['sports_betting', 'casino']);
  const usage = { input_tokens: 1, output_tokens: 1 };
  const reply = (promotions: unknown[]): ModelReply => ({
    ok: true,
    stopReason: 'end_turn',
    usage,
    text: JSON.stringify({ promotions }),
  });
  const client = (r: ModelReply): ModelClient => ({ complete: () => Promise.resolve(r) });
  const page = { url: 'https://totogaming.am/hy/promotions/all', capturedAt: '2026-11-14' };

  it('takes components from the model and keeps the mapped fields', async () => {
    const items = mapEndpoint('totogaming.am', toto);
    const model = reply([
      {
        name: 'ՍԼՈԹ ՄՐՑԱՇԱՐ',
        raw_text: 'ՍԼՈԹ ՄՐՑԱՇԱՐ\nՄիացի՛ր և շահիր',
        terms_url: 'https://evil.example/elsewhere',
        components: [
          { vertical: 'casino', logic: { effect: { value: 'reward', evidence: 'շահիր' } } },
        ],
      },
    ]);
    const { promotions } = await classifyEndpoint(items, {
      ...page,
      client: client(model),
      verticals,
    });
    expect(promotions).toHaveLength(1);
    expect(promotions[0]?.name).toBe('ՍԼՈԹ ՄՐՑԱՇԱՐ');
    expect(promotions[0]?.terms_url).toBe('https://totogaming.am/promotion/grandioza');
    expect(promotions[0]?.raw_text).toBe(items[0]?.raw_text);
    expect(promotions[0]?.components[0]?.logic.effect?.value).toBe('reward');
  });

  it('keeps a title-only endpoint item as unclassified', async () => {
    const items = mapEndpoint('vbet.am', vbet);
    const model = reply([
      {
        name: '«ՍՊՈՐՏ ՌԻԼ»',
        raw_text: '«ՍՊՈՐՏ ՌԻԼ»',
        components: [{ vertical: 'sports', logic: {} }],
      },
    ]);
    const { promotions } = await classifyEndpoint(items, {
      ...page,
      client: client(model),
      verticals,
    });
    expect(promotions).toHaveLength(1);
    expect(rowOf(promotions[0]?.components[0]?.logic ?? {})).toBe('unclassified');
  });

  it('drops an item the model leaves out as not a promotion, and reports it', async () => {
    const items = mapEndpoint('vbet.am', vbet);
    const model = reply([
      {
        name: '«ՍՊՈՐՏ ՌԻԼ»',
        raw_text: '«ՍՊՈՐՏ ՌԻԼ»',
        components: [{ vertical: 'sports', logic: {} }],
      },
    ]);
    const { promotions, report } = await classifyEndpoint(items, {
      ...page,
      client: client(model),
      verticals,
    });
    expect(promotions.map((p) => p.name)).toEqual(['«ՍՊՈՐՏ ՌԻԼ»']);
    expect(promotions[0]?.ends_on).toBe('2026-11-27');
    expect(report.notPromotions).toEqual(['ԲՈՆՈՒՍ']);
  });

  it('drops a promotion the model invented that is not in the response', async () => {
    const items = mapEndpoint('vbet.am', vbet);
    const model = reply([
      {
        name: 'Made Up',
        raw_text: 'Made Up',
        components: [{ vertical: 'sports', logic: {} }],
      },
    ]);
    const { promotions, report } = await classifyEndpoint(items, {
      ...page,
      client: client(model),
      verticals,
    });
    expect(promotions).toEqual([]);
    expect(report.dropped.map((d) => d.name)).toContain('Made Up');
  });
});
