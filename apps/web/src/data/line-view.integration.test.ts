/**
 * The line view (S10h spec §2 goals 1–4 and 9, §7.3a, §7.3b): one comparison line with every
 * promotion on it, the newest draft, and whether a competitor promotion on the line changed after
 * that draft's last update.
 */
import type { LogicQuestion, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import type { LineKey } from './line-view.ts';
import { loadLineView } from './line-view.ts';
import type { Workspace } from './workspace.ts';
import { loadWorkspace } from './workspace.ts';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const HOUR = 3_600_000;
const at = (hoursAgo: number): Date => new Date(NOW.getTime() - hoursAgo * HOUR);

type Answers = Partial<Record<LogicQuestion, string>>;
const signup = (form: string): Answers => ({
  attaches_to: 'registration',
  effect: 'reward',
  reward_form: form,
});
const deposit = (form: string): Answers => ({
  attaches_to: 'deposit',
  effect: 'deposit_match',
  reward_form: form,
});

function promo(name: string, ...components: [Vertical, Answers][]) {
  const words = components.flatMap(([, a]) => Object.values(a));
  return parsePromotion({
    name,
    raw_text: [name, 'Offer terms.', ...words].join('\n'),
    components: components.map(([vertical, answers]) => ({
      vertical,
      logic: Object.fromEntries(
        Object.entries(answers).map(([q, value]) => [q, { value, evidence: value }]),
      ),
    })),
  });
}

function fail(): never {
  throw new Error('expected a value');
}

const GAP: LineKey = { vertical: 'casino', row: 'signup_reward', form: 'free_spins' };
const COVERED: LineKey = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' };

let client: Client;
let drop: () => Promise<void>;
let workspace: Workspace;
let runId: string;

async function competitorPromotion(
  id: string,
  name: string,
  promotion: unknown,
  firstSeen: Date,
  status: 'active' | 'pending_removal' = 'active',
): Promise<void> {
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ($1, 'c-alpha', $2, $3, $4, $5, 0, '[]', '[]', $6, '[]', $7)`,
    [id, status, firstSeen, NOW, name, JSON.stringify([name]), JSON.stringify(promotion)],
  );
}

/** A stored draft of a line, last updated `updatedAt`; returns its id. */
async function draft(key: LineKey, updatedAt: Date): Promise<string> {
  const { rows: b } = await client.query<{ id: string }>(
    `INSERT INTO generation_batches (settings, created_at) VALUES ($1, $2) RETURNING id::text`,
    [
      JSON.stringify({ count: 1, verticals: [key.vertical], stance: 'conservative', line: key }),
      updatedAt,
    ],
  );
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO generated_promotions
       (batch_id, position, origin, promotion, reasons, created_at, updated_at)
     VALUES ($1, 0, $2, $3, '[]', $4, $4) RETURNING id::text`,
    [
      b[0]?.id ?? fail(),
      JSON.stringify({ kind: 'gap', ...key, covered_by: 1 }),
      JSON.stringify(promo('Draft', [key.vertical, signup(key.form)])),
      updatedAt,
    ],
  );
  return rows[0]?.id ?? fail();
}

async function change(promotionId: string, recordedAt: Date): Promise<void> {
  await client.query(
    `INSERT INTO promotion_changes
       (competitor_id, scan_run_id, night, promotion_id, name, diff, recorded_at)
     VALUES ('c-alpha', $1, '2026-12-02', $2, 'x', '[]', $3)`,
    [runId, promotionId, recordedAt],
  );
}

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10h_line_view'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '["UKGC"]', now())`,
  );
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ('c-alpha', 'alpha.example', '["casino"]')`,
  );
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ('c-alpha', '2026-12-02', $1, $1, true, $2) RETURNING id::text`,
    [at(1), JSON.stringify({ verticals: { by_vertical: { casino: 2 }, unknown: 0 } })],
  );
  runId = rows[0]?.id ?? fail();
  await competitorPromotion(
    'p-spins',
    'Spins',
    promo('Spins', ['casino', signup('free_spins')]),
    at(48),
  );
  await competitorPromotion(
    'p-dep',
    'Reload',
    promo('Reload', ['casino', deposit('bonus')]),
    at(48),
  );
  // The operator's promotion has two components on two lines.
  await client.query(
    `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
     VALUES ('own-two', 'document', 'doc', $1, now(), now())`,
    [JSON.stringify(promo('Own two', ['casino', signup('bonus')], ['casino', deposit('bonus')]))],
  );
  workspace = (await loadWorkspace(client)) ?? fail();
});

afterAll(async () => {
  await drop();
});

describe('loadLineView', () => {
  it('a gap line: no promotion of yours, the competitor promotion with its component', async () => {
    const view = (await loadLineView(client, workspace, GAP, NOW)) ?? fail();
    expect(view.gap).toBe(true);
    expect(view.onCompare).toBe(true);
    expect(view.label).toContain('Reward for signing up');
    expect(view.you.promotions).toEqual([]);
    expect(view.competitors.map((c) => c.label)).toEqual(['alpha.example']);
    const [spins] = view.competitors[0]?.promotions ?? [];
    expect(spins?.id).toBe('p-spins');
    expect(spins?.onLine).toEqual([0]);
    expect(view.draft).toBeUndefined();
    expect(view.competitorsChangedAfterDraft).toBe(false);
  });

  it('a covered line lists only the matching component of your promotion', async () => {
    const view = (await loadLineView(client, workspace, COVERED, NOW)) ?? fail();
    expect(view.gap).toBe(false);
    const [mine] = view.you.promotions;
    expect(mine?.id).toBe('own-two');
    expect(mine?.onLine).toEqual([1]);
  });

  it('a key with no line, no draft and no chat is undefined', async () => {
    const key: LineKey = { vertical: 'casino', row: 'prize_draw', form: 'cash' };
    expect(await loadLineView(client, workspace, key, NOW)).toBeUndefined();
  });

  it('a line chat keeps a line that is not on /compare open', async () => {
    const key: LineKey = { vertical: 'casino', row: 'loyalty', form: 'points' };
    await client.query(
      `INSERT INTO line_chat_messages (vertical, row, form, role, text, created_at)
       VALUES ('casino', 'loyalty', 'points', 'user', 'hello', now())`,
    );
    const view = (await loadLineView(client, workspace, key, NOW)) ?? fail();
    expect(view.onCompare).toBe(false);
    expect(view.draft).toBeUndefined();
  });

  it('a stored draft keeps a line that is not on /compare open', async () => {
    const key: LineKey = { vertical: 'casino', row: 'missions', form: 'cash' };
    const id = await draft(key, at(10));
    const view = (await loadLineView(client, workspace, key, NOW)) ?? fail();
    expect(view.onCompare).toBe(false);
    expect(view.draft?.id).toBe(id);
  });
});

describe('competitorsChangedAfterDraft', () => {
  it('turns on with a change after the draft, and off once the draft is updated later', async () => {
    const id = await draft(GAP, at(10));
    let view = (await loadLineView(client, workspace, GAP, NOW)) ?? fail();
    expect(view.draft?.id).toBe(id);
    expect(view.competitorsChangedAfterDraft).toBe(false);

    await change('p-spins', at(5));
    view = (await loadLineView(client, workspace, GAP, NOW)) ?? fail();
    expect(view.competitorsChangedAfterDraft).toBe(true);

    await client.query(`UPDATE generated_promotions SET updated_at = $2 WHERE id = $1`, [
      id,
      at(2),
    ]);
    view = (await loadLineView(client, workspace, GAP, NOW)) ?? fail();
    expect(view.competitorsChangedAfterDraft).toBe(false);
  });

  it('turns on when a competitor promotion joined the line after the draft', async () => {
    const key: LineKey = { vertical: 'casino', row: 'signup_reward', form: 'cash' };
    await draft(key, at(10));
    await competitorPromotion('p-new', 'New', promo('New', ['casino', signup('cash')]), at(3));
    const view = (await loadLineView(client, workspace, key, NOW)) ?? fail();
    expect(view.competitorsChangedAfterDraft).toBe(true);
  });

  it('turns on when a competitor promotion left the line after the draft', async () => {
    const key: LineKey = { vertical: 'casino', row: 'signup_reward', form: 'mixed' };
    await draft(key, at(10));
    await competitorPromotion(
      'p-left',
      'Left',
      promo('Left', ['casino', signup('mixed')]),
      at(48),
      'pending_removal',
    );
    await change('p-left', at(4));
    const view = (await loadLineView(client, workspace, key, NOW)) ?? fail();
    expect(view.competitorsChangedAfterDraft).toBe(true);
  });
});
