import { describe, expect, it } from 'vitest';
import { listEndpoint, mapEndpoint } from './endpoint.ts';
import { listOutputJsonSchema } from './list-mode.ts';
import type { ModelClient, ModelReply, ModelRequest } from './model-client.ts';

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

describe('listEndpoint', () => {
  const usage = { input_tokens: 1, output_tokens: 1 };
  const reply = (promotions: unknown[]): ModelReply => ({
    ok: true,
    stopReason: 'end_turn',
    usage,
    text: JSON.stringify({ promotions }),
  });
  const page = { url: 'https://www.vbet.am/hy/promotions', capturedAt: '2026-11-14' };

  it('uses list mode only: the model is asked for names, never for logic', async () => {
    const seen: ModelRequest[] = [];
    const client: ModelClient = {
      complete: (req) => {
        seen.push(req);
        return Promise.resolve(reply([{ name: '«ՍՊՈՐՏ ՌԻԼ»' }]));
      },
    };
    await listEndpoint(mapEndpoint('vbet.am', vbet), { ...page, client });
    expect(seen[0]?.schema).toEqual(listOutputJsonSchema());
  });

  it('keeps the mapped name and link of every item the model names as a promotion', async () => {
    const items = mapEndpoint('vbet.am', vbet);
    const client: ModelClient = {
      complete: () => Promise.resolve(reply([{ name: '«ՍՊՈՐՏ ՌԻԼ»' }, { name: 'ԲՈՆՈՒՍ' }])),
    };
    const { promotions } = await listEndpoint(items, { ...page, client });
    expect(promotions).toEqual([
      { name: '«ՍՊՈՐՏ ՌԻԼ»' },
      { name: 'ԲՈՆՈՒՍ', url: 'https://www.vbet.am/hy/promotions/x' },
    ]);
  });

  it('drops an item the model leaves out as not a promotion, and reports it', async () => {
    const items = mapEndpoint('vbet.am', vbet);
    const client: ModelClient = {
      complete: () => Promise.resolve(reply([{ name: '«ՍՊՈՐՏ ՌԻԼ»' }])),
    };
    const { promotions, report } = await listEndpoint(items, { ...page, client });
    expect(promotions.map((p) => p.name)).toEqual(['«ՍՊՈՐՏ ՌԻԼ»']);
    expect(report.notPromotions).toEqual(['ԲՈՆՈՒՍ']);
  });

  it('never lets the model add a promotion that is not in the response', async () => {
    const items = mapEndpoint('vbet.am', vbet);
    const client: ModelClient = {
      complete: () => Promise.resolve(reply([{ name: 'Made Up' }, { name: '«ՍՊՈՐՏ ՌԻԼ»' }])),
    };
    const { promotions, report } = await listEndpoint(items, { ...page, client });
    expect(promotions.map((p) => p.name)).toEqual(['«ՍՊՈՐՏ ՌԻԼ»']);
    expect(report.dropped.map((d) => d.name)).toContain('Made Up');
  });
});
