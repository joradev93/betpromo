/**
 * S10c generate screens against a real Postgres: the demand signals behind the disabled export
 * options (decision 33), and the compliance a generated promotion is shown with (the stored result
 * only while the store does not mark it stale; CLAUDE.md rule 7).
 */
import type { Rule } from '@betpromo/compliance';
import { bundledCategoryMap, loadRuleset } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import type { ChatInterpreter } from '@betpromo/generation';
import { deterministicInterpreter } from '@betpromo/generation';
import { inTransaction } from '@betpromo/identity';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { demandCounts, isDemandOption, recordDemandSignal } from './demand-signals.ts';
import { shownCompliance } from './generated-compliance.ts';
import {
  createBatch,
  loadGeneratedPromotion,
  recheckStaleForScreens,
  sendChatMessage,
} from './generation-store.ts';
import { RECHECK_LOCK, withLatestRuleset } from './ruleset.ts';
import { recheckOwnPromotions } from './settings.ts';

const NOW = new Date('2026-12-01T09:00:00.000Z');
const TODAY = '2026-12-01';

const rule = (max: number): Rule =>
  ({
    id: 'OWN-001',
    jurisdiction: 'internal',
    template: 'MAX_WAGERING',
    value: { max },
    applies_to: 'any component with a wagering requirement',
    verticals: 'all',
    severity: 'hard',
    text: `We never exceed ${String(max)}x wagering.`,
    document: 'Acme promotional policy v3',
    url: 'https://acme.example/policy',
    verified_on: TODAY,
    verified_by: 'owner@acme.example',
    status: 'active',
  }) as Rule;

const rulesetWith = (max: number) =>
  loadRuleset({ internal: [rule(max)], categories: bundledCategoryMap() });

let client: Client;
let drop: () => Promise<void>;
let connect: () => Promise<Client>;

beforeAll(async () => {
  ({ client, drop, connect } = await freshDatabase('betpromo_s10c_generate_screens'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '[]', now())`,
  );
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ('c-rival', 'rival.example', '["casino"]')`,
  );
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ('c-rival', '2026-11-30', $1, $1, true, $2)`,
    [
      '2026-11-30T02:00:00.000Z',
      JSON.stringify({ verticals: { by_vertical: { casino: 1 }, unknown: 0 } }),
    ],
  );
  const rival = parsePromotion({
    name: 'Rival welcome',
    raw_text: 'Rival welcome\nDeposit and get a bonus with 30x wagering.',
    currency: 'GBP',
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'deposit', evidence: 'Deposit' },
          effect: { value: 'deposit_match', evidence: 'get a bonus' },
          reward_form: { value: 'bonus', evidence: 'bonus' },
        },
        match_percent: 100,
        max_bonus: 100,
        wagering_requirement: 30,
      },
    ],
  });
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ('p-rival', 'c-rival', 'active', $1, $1, 'Rival welcome', 0, '[]', '[]', '[]', '[]', $2)`,
    ['2026-11-30T02:00:00.000Z', JSON.stringify(rival)],
  );
});

afterAll(async () => {
  await drop();
});

describe('demand signals (decision 33)', () => {
  it('records one row per click on a disabled option, with the option and the time only', async () => {
    expect(await demandCounts(client)).toEqual({ jira: 0, webhook: 0 });
    await recordDemandSignal(client, 'jira', NOW);
    await recordDemandSignal(client, 'jira', NOW);
    await recordDemandSignal(client, 'webhook', NOW);
    expect(await demandCounts(client)).toEqual({ jira: 2, webhook: 1 });
    const { rows } = await client.query(`SELECT * FROM demand_signals ORDER BY option_id`);
    expect(Object.keys(rows[0] as object).sort()).toEqual(['created_at', 'option_id']);
  });

  it('knows only the two disabled options, in code and in the table', async () => {
    expect(isDemandOption('jira')).toBe(true);
    expect(isDemandOption('webhook')).toBe(true);
    expect(isDemandOption('copy')).toBe(false);
    expect(isDemandOption(undefined)).toBe(false);
    await expect(
      client.query(`INSERT INTO demand_signals (option_id, created_at) VALUES ('slack', now())`),
    ).rejects.toThrow(/check constraint/);
  });
});

describe('the compliance a generated promotion is shown with', () => {
  it('is the stored result while current, and nothing once the rules change', async () => {
    const at35 = rulesetWith(35);
    const batch = await inTransaction(client, () =>
      createBatch(
        client,
        { count: 1, verticals: ['casino'], stance: 'conservative' },
        { ruleset: at35, today: TODAY, now: NOW },
      ),
    );
    const [g] = batch.promotions;
    if (g === undefined) throw new Error('nothing generated');
    expect(g.promotion.components[0]?.wagering_requirement).toBe(30);

    const current = await loadGeneratedPromotion(client, g.id, { ruleset: at35 });
    expect(current?.compliance?.stale).toBe(false);
    expect(shownCompliance(current?.compliance)).toEqual(current?.compliance?.report);

    // The operator tightens the rule to 25x: the stored result (no breach) is stale, and is not
    // shown as the current one (the screen says "not checked yet").
    const after = await loadGeneratedPromotion(client, g.id, { ruleset: rulesetWith(25) });
    expect(after?.compliance?.stale).toBe(true);
    expect(shownCompliance(after?.compliance)).toBeUndefined();
  });

  it('a stale result is checked again when a screen loads, so it is shown, not "not checked"', async () => {
    const batch = await inTransaction(client, () =>
      createBatch(
        client,
        { count: 1, verticals: ['casino'], stance: 'conservative' },
        { ruleset: rulesetWith(35), today: TODAY, now: NOW },
      ),
    );
    const id = batch.promotions[0]?.id ?? '';
    // The workspace ruleset (no own rule stored here) is not the one the batch was checked with.
    const before = await loadGeneratedPromotion(client, id);
    expect(before?.compliance?.stale).toBe(true);
    expect(shownCompliance(before?.compliance)).toBeUndefined();

    const ruleset = await recheckStaleForScreens(client, NOW);
    const after = await loadGeneratedPromotion(client, id, { ruleset });
    expect(after?.compliance?.stale).toBe(false);
    expect(shownCompliance(after?.compliance)).toBeDefined();
  });

  it('is nothing when no result was stored', () => {
    expect(shownCompliance(undefined)).toBeUndefined();
  });
});

describe('the screens write under the re-check lock (ruleset.ts)', () => {
  it('generating and a chat edit inside withLatestRuleset store their rows and leave no transaction open', async () => {
    const at35 = rulesetWith(35);
    const load = () => Promise.resolve(at35);
    const batch = await withLatestRuleset(
      client,
      (ruleset) =>
        createBatch(
          client,
          { count: 1, verticals: ['casino'], stance: 'conservative' },
          { ruleset, today: TODAY, now: NOW },
        ),
      load,
    );
    const id = batch.promotions[0]?.id ?? '';
    const turn = await withLatestRuleset(
      client,
      (ruleset) => sendChatMessage(client, id, 'wagering 40x', { ruleset, today: TODAY, now: NOW }),
      load,
    );
    expect(turn.patch).toBeDefined();
    // Seen from another session: committed.
    const other = await connect();
    try {
      const { rows } = await other.query<{ w: number }>(
        `SELECT (promotion -> 'components' -> 0 ->> 'wagering_requirement')::int AS w
           FROM generated_promotions WHERE id = $1`,
        [id],
      );
      expect(rows[0]?.w).toBe(40);
    } finally {
      await other.end();
    }
    // No transaction left open: now() moves between two statements only outside one.
    const first = await client.query<{ t: Date }>('SELECT now() AS t');
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await client.query<{ t: Date }>('SELECT now() AS t');
    expect(second.rows[0]?.t.getTime()).toBeGreaterThan(first.rows[0]?.t.getTime() ?? Infinity);
  });
});

/** True when the session with backend `pid` holds the re-check lock (ruleset.ts). */
async function holdsRecheckLock(observer: Client, pid: number): Promise<boolean> {
  const { rows } = await observer.query(
    `SELECT 1 FROM pg_locks
      WHERE locktype = 'advisory' AND classid = $1 AND objid = $2 AND objsubid = 2
        AND granted AND pid = $3`,
    [RECHECK_LOCK[0], RECHECK_LOCK[1], pid],
  );
  return rows.length === 1;
}

describe("one transaction owner: the store writes inside the caller's transaction", () => {
  const TX_WARNING = /transaction in progress/;

  it('outside a transaction the store refuses to write', async () => {
    await expect(
      createBatch(
        client,
        { count: 1, verticals: ['casino'], stance: 'conservative' },
        { ruleset: rulesetWith(35), today: TODAY, now: NOW },
      ),
    ).rejects.toThrow(/transaction block/);
  });

  it('no nested BEGIN or stray COMMIT, and the lock is still held after the writes', async () => {
    const at35 = rulesetWith(35);
    const load = () => Promise.resolve(at35);
    const notices: string[] = [];
    const onNotice = (n: { message?: string | undefined }) => {
      notices.push(n.message ?? '');
    };
    client.on('notice', onNotice);
    try {
      const pid = (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]
        ?.pid as number;
      const held: boolean[] = [];
      const batch = await withLatestRuleset(
        client,
        async (ruleset) => {
          const made = await createBatch(
            client,
            { count: 1, verticals: ['casino'], stance: 'conservative' },
            { ruleset, today: TODAY, now: NOW },
          );
          held.push(await holdsRecheckLock(client, pid));
          return made;
        },
        load,
      );
      const id = batch.promotions[0]?.id ?? '';
      await withLatestRuleset(
        client,
        async (ruleset) => {
          const turn = await sendChatMessage(client, id, 'wagering 33x', {
            ruleset,
            today: TODAY,
            now: NOW,
          });
          held.push(await holdsRecheckLock(client, pid));
          return turn;
        },
        load,
      );
      await recheckOwnPromotions(client, NOW);
      expect(held).toEqual([true, true]);
      expect(notices.filter((m) => TX_WARNING.test(m))).toEqual([]);
      expect(await holdsRecheckLock(client, pid)).toBe(false);
    } finally {
      client.off('notice', onNotice);
    }
  });

  it('a chat turn retried after a change meanwhile still holds the lock, and frees the row', async () => {
    const at35 = rulesetWith(35);
    const load = () => Promise.resolve(at35);
    const deps = { ruleset: at35, today: TODAY, now: NOW };
    const other = await connect();
    const notices: string[] = [];
    const onNotice = (n: { message?: string | undefined }) => {
      notices.push(n.message ?? '');
    };
    client.on('notice', onNotice);
    try {
      const pid = (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]
        ?.pid as number;
      const batch = await inTransaction(client, () =>
        createBatch(client, { count: 1, verticals: ['casino'], stance: 'conservative' }, deps),
      );
      const id = batch.promotions[0]?.id ?? '';
      // Another session edits the promotion while each attempt is interpreted: the first attempt
      // finds the version changed, the second does too. Each time, the lock must still be held.
      const edits = ['wagering 21x', 'wagering 22x'];
      const held: boolean[] = [];
      const racing: ChatInterpreter = {
        async interpret(message, context) {
          held.push(await holdsRecheckLock(other, pid));
          const next = edits.shift();
          if (next !== undefined) {
            await inTransaction(other, () => sendChatMessage(other, id, next, deps));
          }
          return deterministicInterpreter.interpret(message, context);
        },
      };
      const turn = await withLatestRuleset(
        client,
        (ruleset) =>
          sendChatMessage(client, id, 'max bonus 150', {
            ruleset,
            today: TODAY,
            now: NOW,
            interpreter: racing,
          }),
        load,
      );
      expect(held).toEqual([true, true]);
      expect(turn.patch).toBeUndefined();
      expect(turn.promotion.promotion.components[0]?.wagering_requirement).toBe(22);
      expect(notices.filter((m) => TX_WARNING.test(m))).toEqual([]);
    } finally {
      client.off('notice', onNotice);
      await other.end();
    }
  });
});
