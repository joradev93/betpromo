/**
 * The money words and the one money line on every promotion card (S10i; the full table is in the
 * calculator since the owner's request after user test 6). Never a number where the terms do not
 * allow one.
 */
import type { Figure } from '@betpromo/economics';
import type { ParsedPromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MoneyAssumptionsContext, MoneySummary, OpenCalculatorContext } from './money-summary.tsx';
import {
  FIGURE_LABEL,
  differenceCell,
  differenceText,
  NOT_COMPARABLE,
  assumptionText,
  figureText,
  notCalculableText,
} from './money-text.ts';

const money = (low: number, high: number, extra: Partial<Figure> = {}): Figure => ({
  id: 'value_per_player',
  unit: 'money',
  range: { low, high },
  ...extra,
});

describe('figureText', () => {
  it('shows a range in the promotion currency, rounded', () => {
    expect(figureText(money(40.2, 69.8), 'AMD')).toBe('40 – 70 AMD');
    expect(figureText(money(9.6, 9.6), 'AMD')).toBe('9.60 AMD');
  });

  it('says a level pays nothing when the average deposit is below its minimum', () => {
    expect(figureText(money(0, 0, { note: 'below_min_deposit' }), 'AMD')).toBe(
      'nothing: your average deposit is below the minimum deposit',
    );
  });

  it('shows a multiplier range in whole times', () => {
    expect(
      figureText(
        { id: 'break_even_wagering', unit: 'multiplier', range: { low: 16.67, high: 33.33 } },
        'AMD',
      ),
    ).toBe('17x – 33x');
  });

  it('says why a value is only an upper bound, and never calls an offer free', () => {
    expect(
      figureText(money(200, 200, { bound: 'up_to', note: 'wagering_not_stated' }), 'AMD'),
    ).toBe('up to 200 AMD (wagering not stated)');
    expect(figureText(money(4000, 6300, { bound: 'up_to', note: 'capped' }), 'AMD')).toBe(
      'up to 6,300 AMD (capped by max win)',
    );
    expect(figureText(money(0, 40, { bound: 'up_to', note: 'not_modelled' }), 'AMD')).toBe(
      'up to 40 AMD (not modelled at the lower RTP)',
    );
    expect(figureText(money(0, 0, { unreliable: true }), 'AMD')).toBe(
      'not modelled: wagering at or above break-even',
    );
    expect(figureText({ ...money(500, 500, { bound: 'up_to' }), id: 'reward_range' }, 'AMD')).toBe(
      'up to 500 AMD',
    );
  });

  it('never guesses a currency the promotion does not state', () => {
    expect(figureText(money(100, 100), undefined)).toBe('100');
  });
});

describe('assumptionText and notCalculableText', () => {
  it('says which RTP range a figure assumed', () => {
    expect(
      assumptionText({ id: 'rtp_range', category: 'slots', range: { low: 0.94, high: 0.97 } }),
    ).toBe('At RTP 94–97% (slots, typical)');
    expect(
      assumptionText({ id: 'rtp_range', category: 'live', range: { low: 0.94, high: 0.995 } }),
    ).toBe('At RTP 94–99.5% (live casino, typical)');
  });

  it('names the missing terms by their labels', () => {
    expect(
      notCalculableText({
        kind: 'not_calculable',
        reason: 'missing_terms',
        missing: ['spin_value'],
      }),
    ).toMatch(/^Not calculable: .*not stated$/);
    expect(notCalculableText({ kind: 'not_calculable', reason: 'completion_unknown' })).toBe(
      'Not calculable: how many players finish is unknown',
    );
  });
});

const answer = (value: string) => ({ value, evidence: value });

const promotion = (component: Record<string, unknown>): ParsedPromotion =>
  ({
    name: 'Offer',
    raw_text: 'Offer',
    currency: 'AMD',
    verticals: ['casino'],
    components: [{ vertical: 'casino', ...component }],
  }) as unknown as ParsedPromotion;

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('MoneySummary: one line on the card', () => {
  const freeSpins = promotion({
    logic: {
      attaches_to: answer('registration'),
      earned_when: answer('any_result'),
      effect: answer('reward'),
      reward_form: answer('free_spins'),
    },
    spins_count: 70,
    spin_value: 90,
    wagering_requirement: 3,
  });

  it('gives the value per player, and no calculator link outside a line page', () => {
    const html = renderToStaticMarkup(<MoneySummary promotion={freeSpins} />);
    expect(html).toContain('data-testid="money-summary"');
    expect(text(html)).toContain('Value per player (your cost): 4,856 – 5,561 AMD');
    expect(html).not.toContain('data-testid="open-calculator"');
  });

  it('says a value over deposit levels is for every deposit, and at which deposit', () => {
    const levels = promotion({
      logic: {
        attaches_to: answer('deposit'),
        earned_when: answer('any_result'),
        effect: answer('deposit_match'),
        reward_form: answer('bonus'),
      },
      levels: [
        { condition: '1st', match_percent: 100, min_deposit: 1000, wagering_requirement: 5 },
        { condition: '2nd', match_percent: 120, min_deposit: 5000, wagering_requirement: 5 },
      ],
    });
    expect(text(renderToStaticMarkup(<MoneySummary promotion={levels} />))).toContain(
      'Value per player (your cost): 4,900 – 5,950 AMD · if the player makes every deposit, each at its minimum deposit',
    );
  });

  it('uses the calculator assumptions and says which RTP it used (user test 8)', () => {
    const typical = text(renderToStaticMarkup(<MoneySummary promotion={freeSpins} />));
    expect(typical).toContain('4,856 – 5,561 AMD · RTP 94–97%');
    const set = text(
      renderToStaticMarkup(
        <MoneyAssumptionsContext.Provider value={{ rtp: { low: 0.96, high: 0.96 } }}>
          <MoneySummary promotion={freeSpins} />
        </MoneyAssumptionsContext.Provider>,
      ),
    );
    expect(set).toContain('5,322 AMD · RTP 96%');
  });

  it('says the deposit is wagered before the bonus', () => {
    expect(assumptionText({ id: 'deposit_wagering', times: 5 })).toBe(
      'The deposit is wagered 5x before the bonus: its expected loss is taken off',
    );
  });

  it("calls a competitor's value their cost, not yours (user test 7)", () => {
    const shown = text(renderToStaticMarkup(<MoneySummary promotion={freeSpins} whose="theirs" />));
    expect(shown).toContain('Value per player (their cost): 4,856 – 5,561 AMD');
    expect(shown).not.toContain('your cost');
  });

  it('keeps the reason a single value is only an upper bound', () => {
    const capped = promotion({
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
    });
    expect(text(renderToStaticMarkup(<MoneySummary promotion={capped} />))).toContain(
      'up to 6,300 AMD (capped by max win)',
    );
  });

  it('links to the calculator on a line page', () => {
    const html = renderToStaticMarkup(
      <OpenCalculatorContext.Provider value={() => undefined}>
        <MoneySummary promotion={freeSpins} />
      </OpenCalculatorContext.Provider>,
    );
    expect(html).toContain('data-testid="open-calculator"');
  });

  it('gives a prize pool its total and cost per week', () => {
    const pool = {
      ...promotion({
        logic: {
          attaches_to: answer('play'),
          earned_when: answer('rank'),
          effect: answer('reward'),
          reward_form: answer('cash'),
        },
        prize_pool: 70_000,
      }),
      starts_on: '2026-10-01',
      ends_on: '2026-10-14',
    } as unknown as ParsedPromotion;
    expect(text(renderToStaticMarkup(<MoneySummary promotion={pool} />))).toContain(
      'Total cost: 70,000 AMD · 35,000 AMD per week',
    );
  });

  it('says why an offer cannot be priced, with no number', () => {
    const html = renderToStaticMarkup(
      <MoneySummary
        promotion={promotion({
          logic: {
            attaches_to: answer('play'),
            earned_when: answer('tasks'),
            effect: answer('reward'),
            reward_form: answer('bonus'),
          },
          tasks: ['Play 10 rounds'],
        })}
      />,
    );
    expect(text(html)).toContain('Not calculable');
  });
});

describe('the labels Misho asked for', () => {
  it('names the average prize and the cost per week', () => {
    expect(FIGURE_LABEL.per_paid_place).toBe('Average prize per paid place');
    expect(FIGURE_LABEL.per_week).toBe('Cost per week');
    expect(FIGURE_LABEL.value_at_avg_deposit).toBe('Value at your average deposit');
  });

  it('words a difference as more, less or about the same', () => {
    expect(differenceText({ low: 739, high: 1444 }, 'AMD')).toBe('739 – 1,444 AMD more per player');
    expect(differenceText({ low: -50, high: 20 }, 'AMD')).toBe('about the same (−50 to +20 AMD)');
    expect(differenceText({ low: 0, high: 0 }, 'AMD')).toBe('the same');
  });

  it('still compares when one value is only an upper bound, in the direction that is sure', () => {
    // Your draft is capped at 6,300; the competitor is worth 4,856 – 5,561.
    expect(
      differenceCell(
        { range: { low: 6300, high: 6300 }, upTo: true },
        { range: { low: 4856, high: 5561 }, upTo: false },
        'AMD',
      ),
    ).toBe('up to 1,444 AMD less per player');
    expect(
      differenceCell(
        { range: { low: 100, high: 100 }, upTo: false },
        { range: { low: 300, high: 300 }, upTo: true },
        'AMD',
      ),
    ).toBe('up to 200 AMD more per player');
    expect(
      differenceCell(
        { range: { low: 100, high: 100 }, upTo: true },
        { range: { low: 300, high: 300 }, upTo: true },
        'AMD',
      ),
    ).toBe(NOT_COMPARABLE);
  });
});
