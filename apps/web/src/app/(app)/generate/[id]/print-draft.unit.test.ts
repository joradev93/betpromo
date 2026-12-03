/**
 * The draft as a printable document, saved as PDF from the browser's print window (owner request
 * after user test 8, 2026-12-03: export was JSON only). Same words as the screen; nothing the
 * draft does not state.
 */
import { parsePromotion } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { draftDocument } from './print-draft.ts';

const draft = parsePromotion({
  name: 'Welcome <b>offer</b> & more',
  raw_text: 'Casino: make a qualifying deposit to have your deposit matched.',
  currency: 'AMD',
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'deposit', evidence: 'make a qualifying deposit' },
        effect: { value: 'deposit_match', evidence: 'to have your deposit matched' },
        reward_form: { value: 'bonus', evidence: 'deposit matched' },
      },
      wagering_requirement: 5,
      levels: [
        { condition: 'Deposit 1', match_percent: 100, max_bonus: 3000 },
        { condition: 'Deposit 2', match_percent: 120, max_bonus: 30000 },
      ],
    },
  ],
});

describe('draftDocument', () => {
  const html = draftDocument(draft);

  it('is a whole HTML document with the name escaped as its title', () => {
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<title>Welcome &lt;b&gt;offer&lt;/b&gt; &amp; more</title>');
    expect(html).not.toContain('<b>offer</b>');
  });

  it('lists the terms in the screen words, level by level', () => {
    expect(html).toContain('<th>Bonus type</th><td>deposit match</td>');
    expect(html).toContain('<th>Wagering requirement</th><td>5x</td>');
    expect(html).toContain('<h3>Level 1 · Deposit 1</h3>');
    expect(html).toContain('<th>Maximum bonus</th><td>30,000 AMD</td>');
  });

  it('ends with the drafted terms text', () => {
    expect(html).toContain('make a qualifying deposit to have your deposit matched.');
    expect(html.indexOf('Drafted terms')).toBeGreaterThan(html.indexOf('Level 2'));
  });
});
