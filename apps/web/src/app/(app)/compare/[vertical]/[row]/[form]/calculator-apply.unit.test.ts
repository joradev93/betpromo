/**
 * Apply from the calculator (owner decision, 2026-12-03; decision 32 amended): the values the
 * manager tried become a patch that goes the chat's way, with a plain list of what changes.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { knobsOf } from '@betpromo/economics';
import { describe, expect, it } from 'vitest';
import { applyPlan } from './calculator-apply.ts';
import { knobGroups } from './calculator-inputs.tsx';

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

describe('applyPlan', () => {
  const knobs = knobsOf(draft);
  const groups = knobGroups(knobs, draft);

  it('turns the tried values into one set operation each, on the right level', () => {
    const plan = applyPlan(draft, { '0.1:wagering_requirement': 4 }, groups);
    expect(plan.patch).toEqual({
      ops: [{ op: 'set', at: 0, level: 1, field: 'wagering_requirement', value: 4 }],
    });
  });

  it('lists each change as the screen names it, before and after', () => {
    const plan = applyPlan(
      draft,
      { '0.0:match_percent': 150, '0.1:wagering_requirement': 4 },
      groups,
    );
    expect(plan.lines).toEqual([
      { label: 'Level 1 · First deposit · Deposit match', from: '100%', to: '150%' },
      { label: 'Level 2 · Second deposit · Wagering requirement', from: '5x', to: '4x' },
    ]);
    expect(plan.message).toBe(
      'Apply from the calculator: Level 1 · First deposit · Deposit match 100% → 150%; Level 2 · Second deposit · Wagering requirement 5x → 4x.',
    );
  });

  it('says a value the draft did not state was not set before', () => {
    const open = {
      ...draft,
      components: [
        {
          ...(draft.components[0] as object),
          levels: [{ condition: 'First', match_percent: 100 }],
        },
      ],
    } as unknown as ParsedPromotion;
    const plan = applyPlan(open, { '0:wagering_requirement': 10 }, knobGroups(knobsOf(open), open));
    expect(plan.lines[0]).toMatchObject({ from: 'not set', to: '10x' });
  });

  it('has nothing to apply when nothing was changed', () => {
    expect(applyPlan(draft, {}, groups).patch.ops).toEqual([]);
  });
});
