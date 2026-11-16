import { buildChangeSet, recommendationsFor, valueText } from '@betpromo/alert';
import type { ChangeSet } from '@betpromo/alert';
import { describe, expect, it } from 'vitest';
import { SCENARIOS, renderScenario } from './scenarios.ts';

const IDS = [
  's01-wagering-change',
  's02-new-on-list-incomplete',
  's03-expired',
  's04-component-added',
  's05-component-removed',
  's06-amount-change',
  's07-reword-and-percent',
  's08-provisional-match',
  's09-newly-stated-value',
  's10-busy-night',
];

/** What each email must show (plan Task 6 table; owner decisions D1–D10). */
const MUST_SHOW: Readonly<Record<string, readonly string[]>> = {
  's01-wagering-change': ['>Changed<', 'Wagering requirement', '3x', '5x'],
  's02-new-on-list-incomplete': [
    '>New<',
    'Weekend Free Spins',
    'Seen on the list page only — details not read yet.',
    'Scan incomplete — removals not checked.',
  ],
  's03-expired': ['>Expired<', 'ԲՈՆՈւՍ ՆՈՐ ԳՐԱՆՑՎՈՂՆԵՐԻՆ', 'Casino · '],
  's04-component-added': ['>Changed<', 'Added: ', 'Casino · Deposit offer'],
  's05-component-removed': [
    '>Changed<',
    'Removed one part: ',
    'Sports · Bet paid as winner on a match event',
    'If your offer still has this, tell your players about it.',
  ],
  's06-amount-change': ['Maximum bonus', '50,000 AMD', '100,000 AMD'],
  's07-reword-and-percent': ['Cashback: ', '100%', '50%'],
  's08-provisional-match': [
    'Provisional match',
    'Matched to: ԵՌԱԿԻ ԲՈՆՈւՍ ՍՊՈՐՏՈւՄ',
    '?match=confirm',
    '?match=reject',
  ],
  's09-newly-stated-value': ['End date', 'not stated before', '31 Dec 2026'],
  's10-busy-night': [
    '— sport Տափօղակով Հոկեյ',
    '>New<',
    '>Changed<',
    'Sports · ',
    'Casino · ',
    'Minimum odds',
    'Wagering requirement',
  ],
};

/** Every whole number token: "1,000 AMD" → ["1,000"], "1.50 → 1.70" → ["1.50", "1.70"]. */
const numbers = (text: string): string[] => text.match(/\d[\d,.]*\d|\d/g) ?? [];

describe('the ten alert scenarios (phase S05)', () => {
  it('are exactly the ten of the plan', () => {
    expect(SCENARIOS.map((s) => s.id)).toEqual(IDS);
  });

  it.each(IDS)('%s renders an email that shows its change', (id) => {
    const scenario = SCENARIOS.find((s) => s.id === id);
    if (scenario === undefined) throw new Error(id);
    const { html } = renderScenario(scenario);
    for (const text of MUST_SHOW[id] ?? []) expect(html).toContain(text);
  });

  it('s07 shows no line for the reworded headline (D1)', () => {
    const scenario = SCENARIOS.find((s) => s.id === 's07-reword-and-percent');
    const set = buildChangeSet(scenario?.build() as never) as ChangeSet;
    expect(
      set.entries.flatMap((e) => e.lines.map((l) => (l.kind === 'field' ? l.field : l.kind))),
    ).toEqual(['cashback_percent']);
  });

  it('s08 is a provisional match in the engine, not only in the email', () => {
    const scenario = SCENARIOS.find((s) => s.id === 's08-provisional-match');
    expect(scenario?.build().result.provisional).toHaveLength(1);
  });

  // D3: a recommendation states only values that are in the change it sits under (review M8:
  // per recommendation, exact number tokens — "5" does not pass because "50,000" exists).
  it.each(IDS)('%s recommendations use no number that is not in their own change', (id) => {
    const scenario = SCENARIOS.find((s) => s.id === id);
    if (scenario === undefined) throw new Error(id);
    const set = buildChangeSet(scenario.build());
    if (set === undefined) throw new Error(`${id}: no change set`);
    const recs = recommendationsFor(set);
    expect(recs.length).toBeGreaterThan(0);
    for (const rec of recs) {
      const entry = set.entries.find((e) => e.promotion_id === rec.promotion_id);
      const line = rec.line === undefined ? undefined : entry?.lines[rec.line];
      const allowed = new Set(
        line?.kind === 'field'
          ? [line.from, line.to]
              .filter((v) => v !== undefined)
              .flatMap((v) => numbers(valueText(line.field, v, entry?.currency)))
          : [],
      );
      for (const n of numbers(rec.text))
        expect(allowed, `${id}: "${n}" in "${rec.text}"`).toContain(n);
    }
  });

  it('the number check itself rejects a near match', () => {
    expect(numbers('Theirs is now 5x.')).toEqual(['5']);
    expect(new Set(numbers('50,000 AMD'))).not.toContain('5');
  });
});
