import { ROW_NAMES } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { ChangeEntry, ChangeSet } from './changes.ts';
import { recommendationsFor } from './recommendations.ts';

const entry = (over: Partial<ChangeEntry>): ChangeEntry => ({
  promotion_id: 'p-0001',
  name: 'Welcome Pack',
  status: 'changed',
  pills: [{ vertical: 'casino', row: 'deposit_offer' }],
  parts: 1,
  list_only: false,
  provisional: false,
  currency: 'AMD',
  currency_before: 'AMD',
  lines: [],
  ...over,
});
const setOf = (...entries: ChangeEntry[]): ChangeSet => ({
  competitor: 'x.am',
  scanned_at: '2026-11-16T02:00:00.000Z',
  complete: true,
  entries,
});
const recs = (...entries: ChangeEntry[]) => recommendationsFor(setOf(...entries));
const texts = (...entries: ChangeEntry[]) => recs(...entries).map((r) => r.text);

const deposit = ROW_NAMES.deposit_offer.toLowerCase();
const component = { vertical: 'casino', row: 'deposit_offer', index: 0 } as const;

/**
 * Owner decisions D3 and 2026-11-16 follow-up: fixed templates, no model call, only the change's
 * own values; one recommendation under each change; plain words; the change itself is written
 * right above, so the recommendation does not repeat it.
 */
describe('recommendationsFor: one per change, attached to it', () => {
  it('a field change gets one recommendation on its own line', () => {
    expect(
      recs(
        entry({
          lines: [
            { kind: 'field', field: 'wagering_requirement', component, from: 3, to: 5 },
            { kind: 'field', field: 'max_bonus', component, from: 50000, to: 100000 },
          ],
        }),
      ),
    ).toEqual([
      {
        promotion_id: 'p-0001',
        line: 0,
        text: `Check this on your similar casino offer (${deposit}). Theirs is now 5x.`,
      },
      {
        promotion_id: 'p-0001',
        line: 1,
        text: `Check this on your similar casino offer (${deposit}). Theirs is now 100,000 AMD.`,
      },
    ]);
  });

  it('a new, expired or first-read promotion gets one recommendation for the whole offer', () => {
    expect(recs(entry({ status: 'new' }))).toEqual([
      {
        promotion_id: 'p-0001',
        text: `Check if you have a similar casino offer (${deposit}). If not, think about making one.`,
      },
    ]);
  });
});

describe('recommendationsFor: the plain texts', () => {
  it('new, seen only on a list', () => {
    expect(texts(entry({ status: 'new', pills: [], list_only: true }))).toEqual([
      'We have not read its page yet, so we cannot compare its terms.',
    ]);
  });

  it('expired', () => {
    expect(texts(entry({ status: 'expired' }))).toEqual([
      `This offer is gone. If you have a similar casino offer (${deposit}), now is a good time to promote it.`,
    ]);
  });

  it('expired, seen only on a list', () => {
    expect(texts(entry({ status: 'expired', pills: [], list_only: true }))).toEqual([
      'This offer is gone. Check if you still need any offer you made to compete with it.',
    ]);
  });

  it('first read of its own page', () => {
    expect(texts(entry({ first_read: true }))).toEqual([
      `Now we know its terms. Check if you have a similar casino offer (${deposit}).`,
    ]);
  });

  it('a provisional match with no other change', () => {
    expect(texts(entry({ provisional: true, matched_to: 'Old Name' }))).toEqual([
      'Please confirm or reject this match first. Then decide what to do.',
    ]);
  });

  it('a value stated for the first time', () => {
    expect(
      texts(entry({ lines: [{ kind: 'field', field: 'max_bonus', component, to: 50000 }] })),
    ).toEqual([`Check this on your similar casino offer (${deposit}). Theirs is now 50,000 AMD.`]);
  });

  it('a value no longer stated', () => {
    expect(
      texts(entry({ lines: [{ kind: 'field', field: 'max_bonus', component, from: 50000 }] })),
    ).toEqual(['They no longer show this on their page. Look at their page before you act.']);
  });

  it('a field of the whole offer is not tied to one part', () => {
    expect(
      texts(entry({ lines: [{ kind: 'field', field: 'ends_on', to: '2026-12-31' }] })),
    ).toEqual(['Check this on your similar offer. Theirs is now 31 Dec 2026.']);
  });

  it('a part added', () => {
    const spins = { vertical: 'casino', row: 'signup_reward', index: 1 } as const;
    expect(texts(entry({ lines: [{ kind: 'component_added', component: spins }] }))).toEqual([
      'Think about adding something similar to your casino offer.',
    ]);
  });

  it('a part removed', () => {
    const spins = { vertical: 'casino', row: 'signup_reward', index: 1 } as const;
    expect(texts(entry({ lines: [{ kind: 'component_removed', component: spins }] }))).toEqual([
      'If your offer still has this, tell your players about it.',
    ]);
  });

  it('a logic answer change', () => {
    expect(
      texts(
        entry({
          lines: [
            {
              kind: 'field',
              field: 'logic.reward_form',
              component,
              from: 'bonus',
              to: 'free_spins',
            },
          ],
        }),
      ),
    ).toEqual([`Check this on your similar casino offer (${deposit}). Theirs is now free spins.`]);
  });

  it('uses no hard words', () => {
    const all = texts(
      entry({ status: 'new' }),
      entry({ status: 'expired', promotion_id: 'p-2' }),
      entry({ promotion_id: 'p-3', first_read: true }),
      entry({
        promotion_id: 'p-4',
        lines: [
          { kind: 'field', field: 'max_bonus', component, from: 1, to: 2 },
          { kind: 'component_added', component: { ...component, index: 1 } },
          { kind: 'component_removed', component },
        ],
      }),
    ).join(' ');
    expect(all).not.toMatch(/\b(comparable|consider|featuring|competed|react|draft)\b/i);
  });
});
