import { buildChangeSet, escapeHtml, valueText } from '@betpromo/alert';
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

  // D3: a recommendation states only values that are in the change itself.
  it.each(IDS)('%s recommendations use no number that is not in the change', (id) => {
    const scenario = SCENARIOS.find((s) => s.id === id);
    if (scenario === undefined) throw new Error(id);
    const set = buildChangeSet(scenario.build());
    if (set === undefined) throw new Error(`${id}: no change set`);
    const { html } = renderScenario(scenario);
    const known = set.entries.flatMap((e) =>
      e.lines.flatMap((l) =>
        l.kind === 'field'
          ? [l.from, l.to]
              .filter((v) => v !== undefined)
              .map((v) => escapeHtml(valueText(l.field, v, e.currency)))
          : [],
      ),
    );
    const drafts = [...html.matchAll(/<span data-rec-text>([^<]*)<\/span>/g)].map(
      (m) => m[1] ?? '',
    );
    expect(drafts.length).toBeGreaterThan(0);
    for (const draft of drafts) {
      const names = set.entries.map((e) => escapeHtml(e.name)).filter((n) => draft.includes(n));
      const rest = names.reduce((text, n) => text.split(n).join(''), draft);
      for (const n of rest.match(/\d[\d,.]*\d|\d/g) ?? []) {
        expect(known.some((k) => k.includes(n))).toBe(true);
      }
    }
  });
});
