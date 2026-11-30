import type { PromotionRecord } from '@betpromo/domain';
import { loadState, saveState } from '@betpromo/identity';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { changedPromotions, loadActivity } from './changes.ts';
import { decideMatch } from './decide-match.ts';

const COMPETITOR = 'c-leo';
const SIGNATURE = 'sig-weekend-reload';

/** The record as it was before the scan that matched it provisionally. */
const before: PromotionRecord = {
  id: 'p-1',
  competitor_id: COMPETITOR,
  first_seen: '2026-11-20T02:00:00.000Z',
  last_seen: '2026-11-28T02:00:00.000Z',
  status: 'active',
  anchors: [],
  known_fingerprints: ['sig-old'],
  known_names: ['Weekend reload'],
  rejected_matches: [],
  name: 'Weekend reload',
  position: 0,
};

/** After the provisional match: renamed, the new signature known, the question open. */
const matched: PromotionRecord = {
  ...before,
  last_seen: '2026-11-29T02:00:00.000Z',
  known_fingerprints: ['sig-old', SIGNATURE],
  known_names: ['Weekend reload', 'Weekend reload bonus'],
  name: 'Weekend reload bonus',
  provisional: { signature: SIGNATURE, previous: before },
};

/** Another record of the same competitor, untouched by every decision. */
const other: PromotionRecord = {
  ...before,
  id: 'p-2',
  known_fingerprints: ['sig-other'],
  known_names: ['Daily spins'],
  name: 'Daily spins',
  position: 1,
};

let client: Client;
let drop: () => Promise<void>;
let scanRunId: string;

async function change(
  promotionId: string,
  field: string,
  provisional: { signature: string; score: number } | null,
): Promise<number> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO promotion_changes
       (competitor_id, scan_run_id, night, promotion_id, name, diff, provisional, recorded_at)
     VALUES ($1, $2, '2026-11-29', $3, 'Weekend reload bonus', $4, $5,
             '2026-11-29T02:00:00Z')
     RETURNING id`,
    [
      COMPETITOR,
      scanRunId,
      promotionId,
      { kind: 'changed', promotion_id: promotionId, field, from: 1, to: 2 },
      provisional,
    ],
  );
  const id = rows[0]?.id;
  if (id === undefined) throw new Error('no change id');
  return Number(id);
}

async function decisionOf(id: number): Promise<string | null> {
  const { rows } = await client.query<{ decision: string | null }>(
    'SELECT decision FROM promotion_changes WHERE id = $1',
    [id],
  );
  const row = rows[0];
  if (row === undefined) throw new Error(`no change ${String(id)}`);
  return row.decision;
}

async function record(id: string): Promise<PromotionRecord> {
  const state = await loadState(client, COMPETITOR);
  const found = state.promotions.find((r) => r.id === id);
  if (found === undefined) throw new Error(`no record ${id}`);
  return found;
}

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10b_decide_match'));
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ($1, 'leovegas.com', '["casino"]')`,
    [COMPETITOR],
  );
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ($1, '2026-11-29', '2026-11-29T02:00:00Z', '2026-11-29T02:00:00Z', true, '{}')
     RETURNING id`,
    [COMPETITOR],
  );
  scanRunId = rows[0]?.id ?? '';
});

afterAll(async () => {
  await drop();
});

beforeEach(async () => {
  await client.query('DELETE FROM promotion_changes');
  await saveState(client, {
    competitor_id: COMPETITOR,
    promotions: [matched, other],
    pages: [{ url: 'https://leovegas.com/promotions', text_hash: 'h1', observations: [] }],
  });
});

describe('decideMatch', () => {
  it('rejects: the signature becomes an anti-anchor and the change is marked rejected', async () => {
    const id = await change('p-1', 'name', { signature: SIGNATURE, score: 0.45 });

    expect(await decideMatch(client, id, 'rejected')).toBe('decided');

    const after = await record('p-1');
    expect(after.rejected_matches).toContain(SIGNATURE);
    expect(after.known_fingerprints).not.toContain(SIGNATURE);
    expect(after.provisional).toBeUndefined();
    // Back to what it was before the match: the promotion the user says is different is not
    // reported under this id.
    expect(after.name).toBe('Weekend reload');
    expect(await decisionOf(id)).toBe('rejected');
    expect(await record('p-2')).toEqual(other);
  });

  it('confirms: the signature stays known, the question closes, the change is confirmed', async () => {
    const id = await change('p-1', 'name', { signature: SIGNATURE, score: 0.45 });

    expect(await decideMatch(client, id, 'confirmed')).toBe('decided');

    const after = await record('p-1');
    expect(after.known_fingerprints).toContain(SIGNATURE);
    expect(after.rejected_matches).not.toContain(SIGNATURE);
    expect(after.provisional).toBeUndefined();
    expect(after.name).toBe('Weekend reload bonus');
    expect(await decisionOf(id)).toBe('confirmed');
  });

  it('answers a second decision with already_decided and changes nothing', async () => {
    const id = await change('p-1', 'name', { signature: SIGNATURE, score: 0.45 });
    await decideMatch(client, id, 'rejected');
    const state = await loadState(client, COMPETITOR);

    expect(await decideMatch(client, id, 'confirmed')).toBe('already_decided');

    expect(await loadState(client, COMPETITOR)).toEqual(state);
    expect(await decisionOf(id)).toBe('rejected');
  });

  it('decides every stored change of the same match at once', async () => {
    const first = await change('p-1', 'name', { signature: SIGNATURE, score: 0.45 });
    const second = await change('p-1', 'min_deposit', { signature: SIGNATURE, score: 0.45 });

    await decideMatch(client, first, 'rejected');

    expect(await decisionOf(second)).toBe('rejected');
    expect(await decideMatch(client, second, 'confirmed')).toBe('already_decided');
  });

  it('returns not_provisional for a change with no provisional match and changes nothing', async () => {
    const id = await change('p-2', 'min_deposit', null);
    const state = await loadState(client, COMPETITOR);

    expect(await decideMatch(client, id, 'rejected')).toBe('not_provisional');

    expect(await loadState(client, COMPETITOR)).toEqual(state);
    expect(await decisionOf(id)).toBeNull();
  });

  it('throws for a change that does not exist', async () => {
    await expect(decideMatch(client, 999_999, 'confirmed')).rejects.toThrow(/999999/);
  });
});

describe('the activity panel and a decision', () => {
  const NOW = new Date('2026-11-30T12:00:00.000Z');

  it('shows a provisional match even when its only change is quiet, then its decision', async () => {
    // A rename alone is quiet (D1), but an ambiguous match is shown, never hidden (decision 40),
    // as the alert email does (buildChangeSet).
    const id = await change('p-1', 'name', { signature: SIGNATURE, score: 0.45 });

    const [open] = await loadActivity(client, [COMPETITOR], NOW);
    expect(open).toMatchObject({ id, provisional: { signature: SIGNATURE, score: 0.45 } });
    expect(open).not.toHaveProperty('decision');
    // Changes 7d counts what the panel shows.
    expect(await changedPromotions(client, COMPETITOR, NOW)).toBe(1);

    await decideMatch(client, id, 'confirmed');

    const [decided] = await loadActivity(client, [COMPETITOR], NOW);
    expect(decided).toMatchObject({ id, decision: 'confirmed' });
  });

  it('still drops a quiet change that is not provisional', async () => {
    await change('p-2', 'name', null);
    expect(await loadActivity(client, [COMPETITOR], NOW)).toEqual([]);
    expect(await changedPromotions(client, COMPETITOR, NOW)).toBe(0);
  });
});
