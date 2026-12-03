/** The web app's words for logic answers and choice groups (owner requests, 2026-12-03). */
import { describe, expect, it } from 'vitest';
import { LOGIC_INFO } from './logic-info.ts';
import { fieldLabel, valueText } from './logic-words.ts';

describe('logic words', () => {
  it('uses the industry words for logic answers', () => {
    expect(fieldLabel('logic.effect')).toBe('Bonus type');
    expect(valueText('logic.effect', 'share_back')).toBe('cashback');
  });

  it('says what a choice group means (user test 8: "Choice group A" was not explained)', () => {
    expect(fieldLabel('choice_group')).toBe('Player picks one');
    expect(valueText('choice_group', 'A')).toBe('of the parts marked A');
    expect(LOGIC_INFO['choice_group']).toContain('only one');
  });
});
