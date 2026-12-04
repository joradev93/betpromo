/**
 * The calculator (S10i, owner request after user test 6): one table for every promotion on the line
 * under the same assumptions, the draft's terms to try on the left; the draft is never written.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  assumptionsChanged,
  contextOf,
  panelNeeds,
  readInputs,
  readRtp,
} from './calculator-inputs.tsx';
import { CalculatorView } from './calculator-drawer.tsx';
import type { CompareColumn } from './compare-table.ts';

const answer = (value: string) => ({ value, evidence: value });

const draft = {
  name: 'Draft',
  raw_text: 'Draft',
  currency: 'AMD',
  verticals: ['casino'],
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: answer('registration'),
        earned_when: answer('any_result'),
        effect: answer('reward'),
        reward_form: answer('free_spins'),
      },
      spins_count: 100,
      spin_value: 90,
      wagering_requirement: 3,
      max_win: 6300,
    },
  ],
} as unknown as ParsedPromotion;

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('readInputs', () => {
  const knobs = [
    { key: '0:spins_count', at: 0, field: 'spins_count', value: 100 },
    { key: '0:wagering_requirement', at: 0, field: 'wagering_requirement' },
  ] as const;

  it('uses the changed values and leaves an untried empty term out', () => {
    expect(readInputs(knobs, { '0:spins_count': '120', '0:wagering_requirement': '' })).toEqual({
      changes: { '0:spins_count': 120 },
      problems: {},
    });
  });

  it('blocks the estimate while a stated term is empty or a value is invalid', () => {
    expect(
      readInputs(knobs, { '0:spins_count': '', '0:wagering_requirement': '-5' }).problems,
    ).toEqual({ '0:spins_count': 'empty', '0:wagering_requirement': 'invalid' });
  });
});

describe('panelNeeds: only the inputs that change something', () => {
  const one = (logic: [string, string, string], form: string, fields: object) =>
    ({
      ...draft,
      components: [
        {
          vertical: 'casino',
          logic: {
            attaches_to: answer(logic[0]),
            earned_when: answer(logic[1]),
            effect: answer(logic[2]),
            reward_form: answer(form),
          },
          ...fields,
        },
      ],
    }) as unknown as ParsedPromotion;

  it('free spins: RTP, players and take-up; no deposit', () => {
    expect(panelNeeds(draft)).toEqual({ rtp: true, players: true, deposit: false, levels: 0 });
  });

  it('a cash tournament: nothing to try but its own terms', () => {
    expect(panelNeeds(one(['play', 'rank', 'reward'], 'cash', { prize_pool: 1000 }))).toEqual({
      rtp: false,
      players: false,
      deposit: false,
      levels: 0,
    });
  });

  it('counts the deposit levels, so each later level gets its own deposit and share', () => {
    const levels = one(['deposit', 'any_result', 'deposit_match'], 'bonus', {
      levels: [
        { condition: '1st', match_percent: 100, min_deposit: 1000 },
        { condition: '2nd', match_percent: 120, min_deposit: 5000 },
        { condition: '3rd', match_percent: 150, min_deposit: 10000 },
      ],
    });
    expect(panelNeeds(levels).levels).toBe(3);
    expect(
      panelNeeds(one(['deposit', 'any_result', 'deposit_match'], 'bonus', { match_percent: 100 }))
        .levels,
    ).toBe(0);
  });
  it('a deposit match: the average deposit too', () => {
    expect(
      panelNeeds(
        one(['deposit', 'any_result', 'deposit_match'], 'bonus', {
          match_percent: 100,
          max_bonus: 200,
          wagering_requirement: 10,
        }),
      ).deposit,
    ).toBe(true);
  });
});

describe('contextOf (user test 8: the cards use the calculator assumptions)', () => {
  it('turns what was typed into the assumptions the cards price with', () => {
    expect(
      contextOf({
        rtpLow: '95',
        rtpHigh: '97',
        deposit: '8000',
        levels: [
          { deposit: '', reach: '' },
          { deposit: '15000', reach: '40' },
        ],
      }),
    ).toEqual({
      rtp: { low: 0.95, high: 0.97 },
      deposit: 8000,
      levels: [undefined, { deposit: 15000, reach: 0.4 }],
    });
    expect(contextOf(undefined)).toEqual({});
    expect(contextOf({ rtpLow: '', rtpHigh: '97', deposit: '', levels: [] })).toEqual({});
  });
});

describe('assumptionsChanged (owner request, 2026-12-04: reset the assumptions)', () => {
  const start = { rtpLow: '94', rtpHigh: '97', deposit: '', players: '', takeUp: '', levels: [] };
  const typical = { low: '94', high: '97' };

  it('is false for the start values, and for level fields left empty', () => {
    expect(assumptionsChanged(start, typical)).toBe(false);
    expect(assumptionsChanged({ ...start, levels: [{ deposit: '', reach: ' ' }] }, typical)).toBe(
      false,
    );
  });

  it('is true once any assumption was typed', () => {
    expect(assumptionsChanged({ ...start, rtpHigh: '96' }, typical)).toBe(true);
    expect(assumptionsChanged({ ...start, deposit: '5000' }, typical)).toBe(true);
    expect(assumptionsChanged({ ...start, players: '100' }, typical)).toBe(true);
    expect(assumptionsChanged({ ...start, takeUp: '40' }, typical)).toBe(true);
    expect(assumptionsChanged({ ...start, levels: [{ deposit: '', reach: '30' }] }, typical)).toBe(
      true,
    );
  });
});

describe('readRtp', () => {
  it('reads an RTP range typed in percent, or one value when both ends are equal', () => {
    expect(readRtp('94', '97')).toEqual({ low: 0.94, high: 0.97 });
    expect(readRtp('96', '96')).toEqual({ low: 0.96, high: 0.96 });
  });

  it('refuses an empty end, an end outside 1–99.9 and a range the wrong way round', () => {
    expect(readRtp('', '97')).toBe('invalid');
    expect(readRtp('0', '97')).toBe('invalid');
    expect(readRtp('94', '100')).toBe('invalid');
    expect(readRtp('97', '94')).toBe('invalid');
  });
});

describe('CalculatorView', () => {
  const rival = {
    ...draft,
    components: [{ ...(draft.components[0] as object), spins_count: 70, max_win: undefined }],
  } as unknown as ParsedPromotion;
  const columns: CompareColumn[] = [
    { id: 'c', kind: 'competitor', party: 'toto.example', promotion: rival, onLine: [0] },
    { id: 'draft', kind: 'draft', party: 'Your draft', promotion: draft, onLine: [0] },
  ];
  const html = renderToStaticMarkup(<CalculatorView columns={columns} />);

  it('has one set of assumptions for every offer and the draft terms to try', () => {
    expect(html).toContain('data-testid="calculator"');
    // A reset for the assumptions, off while nothing was typed (owner request, 2026-12-04).
    expect(html).toMatch(
      /data-testid="calculator-assumptions-reset"[^>]*disabled|disabled[^>]*data-testid="calculator-assumptions-reset"/,
    );
    expect(html).toContain('Same assumptions for every offer');
    expect(html).toContain('data-testid="calculator-players"');
    expect(html).toContain('data-testid="calculator-take-up"');
    // The RTP range is shown, preset to the typical slots range, never hidden behind a choice.
    expect(html).toMatch(
      /data-testid="calculator-rtp-low"[^>]*value="94"|value="94"[^>]*data-testid="calculator-rtp-low"/,
    );
    expect(html).toMatch(
      /data-testid="calculator-rtp-high"[^>]*value="97"|value="97"[^>]*data-testid="calculator-rtp-high"/,
    );
    // Take-up counts only with players: it waits for them.
    expect(html).toMatch(
      /data-testid="calculator-take-up"[^>]*disabled|disabled[^>]*data-testid="calculator-take-up"/,
    );
    expect(html).not.toContain('data-testid="calculator-deposit"');
    expect(html).toMatch(
      /data-knob="0:spins_count"[^>]*value="100"|value="100"[^>]*data-knob="0:spins_count"/,
    );
  });

  it('prices every promotion in one table, the draft first, with the difference', () => {
    const heads = [...html.matchAll(/data-column="(\w+)"/g)].map((m) => m[1]);
    expect(heads).toEqual(['draft', 'competitor']);
    expect(html).toContain('data-row="money.difference"');
    expect(text(html)).toContain('Simple model: ignores busting, volatility and max-bet rules.');
  });

  it('shows an em-dash where a money row has nothing to say for a promotion', () => {
    const row = html.match(/<tr[^>]*data-row="money.difference"[^>]*>(.*?)<\/tr>/)?.[1] ?? '';
    expect(row).toContain('>—<');
    expect(row).not.toContain('>not stated<');
  });

  it('says there is nothing to try without a draft', () => {
    const noDraft = renderToStaticMarkup(
      <CalculatorView columns={[columns[0] as CompareColumn]} />,
    );
    expect(text(noDraft)).toContain('There is no draft on this line yet');
  });
});

describe('the draft fields, grouped (owner request, 2026-12-03)', () => {
  const levelled = {
    ...draft,
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: answer('deposit'),
          earned_when: answer('any_result'),
          effect: answer('deposit_match'),
          reward_form: answer('bonus'),
        },
        levels: [
          { condition: 'First deposit', match_percent: 100, wagering_requirement: 5 },
          { condition: 'Second deposit', match_percent: 120, wagering_requirement: 5 },
        ],
      },
    ],
  } as unknown as ParsedPromotion;
  const html = renderToStaticMarkup(
    <CalculatorView
      columns={[
        { id: 'draft', kind: 'draft', party: 'Your draft', promotion: levelled, onLine: [0] },
      ]}
    />,
  );

  it('puts each level in its own card with its header', () => {
    expect(html.match(/data-knob-group=/g)).toHaveLength(2);
    expect(text(html)).toContain('Level 1 · First deposit');
    expect(text(html)).toContain('Level 2 · Second deposit');
  });

  it('labels fields shortly, with no part number when the draft has one part', () => {
    expect(text(html)).not.toMatch(/1\. Level/);
    expect(text(html)).not.toMatch(/1\. Wagering/);
    expect(html).toMatch(/<label[^>]*>Wagering requirement<\/label>/);
  });
});
