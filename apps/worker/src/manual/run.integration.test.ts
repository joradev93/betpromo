/**
 * S10f §6.1–6.4: the manual run executor reads every source of a claimed run in order, writes typed
 * steps (codes and numbers only), runs the checks and ends the run. Real Postgres, local sites on
 * 127.0.0.1, real files in a temporary uploads directory, a scripted model client with usage
 * (never the real API), behind the real budget guard.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Ruleset } from '@betpromo/compliance';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from '@betpromo/compliance';
import { SCAN_PARSER_MODEL, parsePromotion } from '@betpromo/domain';
import { parseManifest, saveManifest } from '@betpromo/manifest';
import type { ModelClient, ModelReply, ModelRequest } from '@betpromo/parser';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { playwrightLauncher } from '../browser-fetcher.ts';
import { withCompetitorLock } from '../lock.ts';
import { fakeClock } from '../pacer.ts';
import { saveTarget } from '../targets.ts';
import { freshDatabase } from '../test/db.ts';
import type { SitePromo, TestSite } from '../test/site.ts';
import { promo, startTestSite } from '../test/site.ts';
import type { ScanLimits } from './limits.ts';
import type { RunDeps } from './run.ts';
import { runManualScan } from './run.ts';
import type { ItemKey, RunItem, RunRow, StepRow } from './store.ts';
import { claimQueued, createRun, markLearned, requestStop, stepsAfter } from './store.ts';

let db: { client: pg.Client; connect(): Promise<pg.Client>; drop(): Promise<void> };
let uploads: string;
const previousDir = process.env['BETPROMO_UPLOADS_DIR'];
beforeAll(async () => {
  db = await freshDatabase('betpromo_s10f_run');
  uploads = await mkdtemp(join(tmpdir(), 'betpromo-run-'));
  process.env['BETPROMO_UPLOADS_DIR'] = uploads;
});
afterAll(async () => {
  if (previousDir === undefined) delete process.env['BETPROMO_UPLOADS_DIR'];
  else process.env['BETPROMO_UPLOADS_DIR'] = previousDir;
  await rm(uploads, { recursive: true, force: true });
  await db.drop();
});
beforeEach(async () => {
  await db.client.query(
    `TRUNCATE manual_scans, manual_scan_items, manual_scan_steps, worker_heartbeat,
              own_promotions, own_sources, compliance_results, competitor_promotions,
              competitor_pages, resource_health, site_manifests, scan_targets, scan_runs,
              promotion_changes, competitor_learning, workspace CASCADE`,
  );
  await db.client.query(
    `INSERT INTO workspace (id, name, website, products, jurisdictions, competitor_limit, created_at)
     VALUES ('default', 'Acme', 'https://own.test', '["casino"]', '["UKGC"]', 3, now())`,
  );
});

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

const CLAIMANT = 'test:1';
const NOW = Date.UTC(2026, 10, 30, 10);
const LIMITS: ScanLimits = { runUsd: 5, monthUsd: 10, modelCalls: 150 };

/** The operator's own rule (docs/compliance-rules.md, "The operator's own rules"): active. */
const OWN_RULE = {
  id: 'ACME-INT-001',
  jurisdiction: 'internal',
  template: 'MAX_WAGERING',
  value: { max: 35 },
  applies_to: 'any component with a wagering requirement',
  verticals: 'all',
  severity: 'hard',
  text: 'We never exceed 35x wagering.',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  verified_on: '2026-11-27',
  verified_by: 'the customer',
  status: 'active',
};
/** The bundled UKGC and MGA rules: all pending until gate G5, so no rule is active. */
const PENDING_ONLY = loadRuleset({
  regulatory: bundledRegulatoryRules(),
  categories: bundledCategoryMap(),
});
const WITH_OWN_RULE = loadRuleset({
  regulatory: bundledRegulatoryRules(),
  internal: [OWN_RULE],
  categories: bundledCategoryMap(),
});

const notStated = Object.fromEntries(
  ['attaches_to', 'earned_when', 'effect', 'reward_form'].map((q) => [
    q,
    { value: 'not_stated', evidence: '' },
  ]),
);

interface ScriptedModel extends ModelClient {
  readonly requests: ModelRequest[];
}

/**
 * A scripted model: it answers each item page with one promotion named after the page heading,
 * casino, or sports when the heading says "Boost" (an offer outside the operator's products), and
 * with no promotion at all when the heading says "Empty". `reply` replaces the answer; `onCall`
 * runs before it.
 */
function scriptedModel(
  opts: { reply?: () => ModelReply; onCall?: (n: number) => Promise<void> } = {},
): ScriptedModel {
  const requests: ModelRequest[] = [];
  return {
    requests,
    async complete(req) {
      requests.push(req);
      await opts.onCall?.(requests.length);
      if (opts.reply !== undefined) return opts.reply();
      const name = /^1\| # (.+)$/m.exec(req.user)?.[1] ?? 'Unknown';
      const vertical = name.includes('Boost') ? 'sports' : 'casino';
      return {
        ok: true,
        text: JSON.stringify({
          promotions: name.includes('Empty')
            ? []
            : [
                {
                  name,
                  raw_lines: [{ from: 1, to: 2 }],
                  promotion_fields: '{}',
                  components: [{ vertical, ...notStated, fields: '{}' }],
                },
              ],
        }),
        stopReason: 'end_turn',
        model: SCAN_PARSER_MODEL,
        usage: { input_tokens: 1000, output_tokens: 500 },
      };
    },
  };
}

const NO_CREDIT: ModelReply = {
  ok: false,
  status: 400,
  errorType: 'invalid_request_error',
  error: 'HTTP 400: Your credit balance is too low to access the Anthropic API.',
};

/** A local site whose manifest is stored under `domain` (two sites both live on 127.0.0.1). */
async function site(domain: string, promos: readonly SitePromo[]): Promise<TestSite> {
  const s = await startTestSite(promos);
  closers.push(() => s.close());
  await saveManifest(
    db.client,
    parseManifest({ ...s.manifest(), domain }),
    '2026-11-16T09:00:00.000Z',
  );
  return s;
}

async function competitor(id: string, domain: string, enabled = true): Promise<void> {
  await saveTarget(
    db.client,
    { competitor_id: id, domain, active_verticals: ['casino'], egress: { kind: 'direct' } },
    enabled,
  );
}

async function website(url = 'https://own.test/promotions'): Promise<void> {
  await db.client.query(
    `INSERT INTO own_sources (id, kind, ref, name, added_at)
     VALUES ('src-web', 'website', $1, $1, '2026-11-28T15:00:00Z')`,
    [url],
  );
}

const CSV =
  'Name,Product,Free spins,Wagering\nSpins Friday,Casino,50,35x\nReload Monday,Casino,20,30x\n';

async function upload(id: string, content = CSV): Promise<void> {
  const ref = `file-${id}`;
  await writeFile(join(uploads, ref), content);
  await db.client.query(
    `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at)
     VALUES ($1, 'document', $2, 'promos.csv', $3, '2026-11-28T15:30:00Z')`,
    [id, ref, content.length],
  );
}

let ids = 0;
function deps(
  model: ModelClient,
  rulesetFor: RunDeps['rulesetFor'] = () => Promise.resolve(WITH_OWN_RULE),
): RunDeps {
  return {
    clock: fakeClock(NOW),
    launcher: playwrightLauncher({ allowLocal: true }),
    fetcherOptions: { allowLocal: true },
    model,
    newId: () => `p${String((ids += 1))}`,
    tzOffsetMinutes: 0,
    parserVersion: 'test-1',
    rulesetFor,
    uploadsDir: uploads,
  };
}

const items = (...keys: ItemKey[]): RunItem[] => keys.map((key) => ({ key, learn: false }));

/** Create a run, claim it as the worker does, and run it. */
async function run(
  model: ModelClient,
  keys: readonly RunItem[],
  opts: {
    limits?: ScanLimits;
    ruleset?: Ruleset;
    rulesetFor?: RunDeps['rulesetFor'];
    before?: (id: number) => Promise<void>;
  } = {},
): Promise<{ id: number; run: RunRow; steps: StepRow[] }> {
  const created = await createRun(db.client, {
    items: keys,
    limits: opts.limits ?? LIMITS,
    now: new Date(NOW),
  });
  if (!('id' in created)) throw new Error('run refused');
  await opts.before?.(created.id);
  const claimed = await claimQueued(db.client, new Date(NOW), CLAIMANT);
  if (claimed === undefined) throw new Error('nothing to claim');
  const { ruleset } = opts;
  const rulesetFor =
    opts.rulesetFor ?? (ruleset === undefined ? undefined : () => Promise.resolve(ruleset));
  await runManualScan(db.client, deps(model, rulesetFor), claimed, { claimant: CLAIMANT });
  const { rows } = await db.client.query<{
    status: string;
    end_reason: string | null;
    spent_usd: string;
    model_calls: number;
  }>(`SELECT status, end_reason, spent_usd, model_calls FROM manual_scans WHERE id = $1`, [
    created.id,
  ]);
  const row = rows[0];
  if (row === undefined) throw new Error('run gone');
  return {
    id: created.id,
    run: {
      ...claimed,
      status: row.status as RunRow['status'],
      spentUsd: Number(row.spent_usd),
      modelCalls: row.model_calls,
      ...(row.end_reason === null ? {} : { endReason: row.end_reason }),
    },
    steps: await stepsAfter(db.client, created.id, 0),
  };
}

const of = (steps: readonly StepRow[], key: ItemKey): StepRow[] =>
  steps.filter((s) => s.itemKey === key);
const kinds = (steps: readonly StepRow[]): [string, string][] =>
  steps.map((s) => [s.kind, s.state]);

const CASH = promo('cash', 'Casino Cashback', 'casino');
const SPINS = promo('spins', 'Friday Spins', 'casino');
const RELOAD = promo('reload', 'Monday Reload', 'casino');
const OWN = promo('own', 'Own Welcome', 'casino');

async function competitorPromotions(
  id: string,
): Promise<{ name: string; status: string; parsed: boolean }[]> {
  const { rows } = await db.client.query<{ name: string; status: string; parsed: boolean }>(
    `SELECT name, status, promotion IS NOT NULL AS parsed FROM competitor_promotions
      WHERE competitor_id = $1 ORDER BY name`,
    [id],
  );
  return rows;
}

describe('runManualScan', () => {
  it('a run reads own website, then documents, then competitors, then checks', async () => {
    await site('own.test', [OWN]);
    await website();
    await upload('d1');
    await site('rival.test', [CASH, SPINS]);
    await competitor('c-rival', 'rival.test');
    const model = scriptedModel();

    const out = await run(
      model,
      items('own-website', 'doc:d1', 'competitor:c-rival', 'compliance', 'comparison'),
    );

    expect(out.run.status).toBe('done');
    expect(out.run.endReason).toBeUndefined();
    // Item order follows the run: each item's steps come after the previous item's.
    const order = [...new Set(out.steps.map((s) => s.itemKey))];
    expect(order).toEqual([
      'own-website',
      'doc:d1',
      'competitor:c-rival',
      'compliance',
      'comparison',
    ]);
    expect(out.steps.every((s) => s.state !== 'in_progress')).toBe(true);

    expect(kinds(of(out.steps, 'own-website'))).toEqual([
      ['list_read', 'done'],
      ['item_started', 'done'],
      ['scan_applied', 'done'],
    ]);
    expect(of(out.steps, 'own-website')[1]?.data).toEqual({
      index: 1,
      total: 1,
      name: 'Own Welcome',
      end: 'item_parsed',
      kept: 1,
      outOfScope: 0,
    });
    expect(of(out.steps, 'doc:d1').map((s) => [s.kind, s.state, s.data])).toEqual([
      ['document_read', 'done', { promotions: 2 }],
    ]);
    const rival = of(out.steps, 'competitor:c-rival');
    expect(kinds(rival)).toEqual([
      ['list_read', 'done'],
      ['item_started', 'done'],
      ['item_started', 'done'],
      ['scan_applied', 'done'],
    ]);
    expect(rival.at(-1)?.data).toEqual({
      complete: true,
      read: 2,
      unchanged: 0,
      kept: 2,
      outOfScopeKnown: true,
      outOfScope: 0,
    });
    expect(of(out.steps, 'compliance').map((s) => [s.kind, s.state, s.data])).toEqual([
      ['compliance', 'done', { checked: 3 }],
    ]);
    expect(of(out.steps, 'comparison').map((s) => [s.kind, s.state, s.data])).toEqual([
      ['comparison', 'done', {}],
    ]);

    // Spend went through the guard into the run row: one page of the own site and two of the
    // competitor, two passes each.
    expect(model.requests).toHaveLength(6);
    expect(out.run.modelCalls).toBe(6);
    expect(out.run.spentUsd).toBeGreaterThan(0);
    // The competitor scan is recorded under the run, on the worker's local date.
    const runs = await db.client.query(
      `SELECT competitor_id, to_char(night, 'YYYY-MM-DD') AS night, manual_scan_id::int AS m
         FROM scan_runs`,
    );
    expect(runs.rows).toEqual([{ competitor_id: 'c-rival', night: '2026-11-30', m: out.id }]);
    const own = await db.client.query<{ source: string; n: number }>(
      `SELECT source, count(*)::int AS n FROM own_promotions GROUP BY source ORDER BY source`,
    );
    expect(own.rows).toEqual([
      { source: 'document', n: 2 },
      { source: 'website', n: 1 },
    ]);
  });

  it('run limit stops reading, marks the rest skipped, keeps scans incomplete', async () => {
    const s = await site('rival.test', [CASH, SPINS]);
    await competitor('c-rival', 'rival.test');
    await competitor('c-second', 'second.test');
    await run(scriptedModel(), items('competitor:c-rival'));
    expect(await competitorPromotions('c-rival')).toEqual([
      { name: 'Casino Cashback', status: 'active', parsed: true },
      { name: 'Friday Spins', status: 'active', parsed: true },
    ]);

    // The list now shows only a new promotion; its page needs the model, and one call's worst case
    // (64k output tokens) is above the whole run limit.
    s.setPromos([RELOAD]);
    const model = scriptedModel();
    const out = await run(
      model,
      items('competitor:c-rival', 'competitor:c-second', 'compliance', 'comparison'),
      { limits: { runUsd: 0.5, monthUsd: 10, modelCalls: 150 } },
    );

    expect(out.run.status).toBe('stopped');
    expect(out.run.endReason).toBe('run_limit');
    expect(out.run.spentUsd).toBeLessThanOrEqual(0.5);
    expect(model.requests).toHaveLength(0);
    const rival = of(out.steps, 'competitor:c-rival');
    expect(rival.map((s) => [s.kind, s.state])).toEqual([
      ['list_read', 'done'],
      ['item_started', 'skipped'],
      ['halted', 'skipped'],
      ['scan_applied', 'done'],
    ]);
    expect(rival[2]?.data).toEqual({ reason: 'run_limit' });
    expect(rival[3]?.data).toMatchObject({ complete: false, read: 0 });
    expect(of(out.steps, 'competitor:c-second').map((s) => [s.kind, s.state, s.data])).toEqual([
      ['skipped', 'skipped', { reason: 'run_limit' }],
    ]);
    for (const key of ['compliance', 'comparison'] as const) {
      expect(of(out.steps, key).map((s) => [s.kind, s.state, s.data])).toEqual([
        [key, 'skipped', { reason: 'run_ended' }],
      ]);
    }
    // Incomplete: nothing removed, nothing marked for removal.
    const after = await competitorPromotions('c-rival');
    expect(after.filter((p) => p.name !== 'Monday Reload')).toEqual([
      { name: 'Casino Cashback', status: 'active', parsed: true },
      { name: 'Friday Spins', status: 'active', parsed: true },
    ]);
    const recorded = await db.client.query(
      `SELECT complete FROM scan_runs WHERE manual_scan_id = $1`,
      [out.id],
    );
    expect(recorded.rows).toEqual([{ complete: false }]);
  });

  it('Stop while running ends after the page in hand', async () => {
    await site('rival.test', [CASH, SPINS]);
    await competitor('c-rival', 'rival.test');
    await competitor('c-second', 'second.test');
    const other = await db.connect();
    closers.push(() => other.end());
    let runId = 0;
    const model = scriptedModel({
      onCall: async (n) => {
        // The operator presses Stop while the first page is with the model.
        if (n === 1) await requestStop(other, runId);
      },
    });

    const out = await run(model, items('competitor:c-rival', 'competitor:c-second', 'compliance'), {
      before: (id) => {
        runId = id;
        return Promise.resolve();
      },
    });

    expect(out.run.status).toBe('stopped');
    expect(out.run.endReason).toBe('stopped_by_you');
    // The page in hand was finished (both passes); the next page was never started.
    expect(model.requests).toHaveLength(2);
    const rival = of(out.steps, 'competitor:c-rival');
    expect(kinds(rival)).toEqual([
      ['list_read', 'done'],
      ['item_started', 'done'],
      ['halted', 'skipped'],
      ['scan_applied', 'done'],
    ]);
    expect(rival[2]?.data).toEqual({ reason: 'stopped_by_you' });
    expect(rival[3]?.data).toMatchObject({ complete: false, read: 1, kept: 1 });
    expect(await competitorPromotions('c-rival')).toEqual([
      { name: 'Casino Cashback', status: 'active', parsed: true },
      { name: 'Friday Spins', status: 'active', parsed: false },
    ]);
    expect(of(out.steps, 'competitor:c-second').map((s) => s.data)).toEqual([
      { reason: 'stopped_by_you' },
    ]);
    expect(of(out.steps, 'compliance').map((s) => s.data)).toEqual([{ reason: 'run_ended' }]);
  });

  it('no credit ends the run with no_credit', async () => {
    await site('rival.test', [CASH, SPINS]);
    await competitor('c-rival', 'rival.test');
    const model = scriptedModel({ reply: () => NO_CREDIT });

    const out = await run(model, items('competitor:c-rival', 'compliance', 'comparison'));

    expect(out.run.status).toBe('stopped');
    expect(out.run.endReason).toBe('no_credit');
    expect(model.requests).toHaveLength(2);
    // An API error answer with an HTTP status is not billed: it counts $0 (spec §6.5).
    expect(out.run.spentUsd).toBe(0);
    expect(out.run.modelCalls).toBe(2);
    const halted = of(out.steps, 'competitor:c-rival').filter((s) => s.kind === 'halted');
    expect(halted.map((s) => s.data)).toEqual([{ reason: 'no_credit' }]);
    expect(of(out.steps, 'comparison').map((s) => s.data)).toEqual([{ reason: 'run_ended' }]);
  });

  it.each([
    ['failed by the dead-worker check', `status = 'failed', end_reason = 'worker_stopped'`],
    ['claimed by another worker', `claimed_by = 'other:2'`],
  ])('a run %s stops reading and spending, and nothing more is written to it', async (_, set) => {
    await site('rival.test', [CASH, SPINS]);
    await competitor('c-rival', 'rival.test');
    await competitor('c-second', 'second.test');
    const other = await db.connect();
    closers.push(() => other.end());
    let runId = 0;
    const model = scriptedModel({
      onCall: async (n) => {
        // While the first page is with the model, the run stops being this worker's.
        if (n === 1) await other.query(`UPDATE manual_scans SET ${set} WHERE id = $1`, [runId]);
      },
    });
    const out = await run(model, items('competitor:c-rival', 'competitor:c-second', 'compliance'), {
      before: (id) => {
        runId = id;
        return Promise.resolve();
      },
    });

    // The page in hand was finished (both passes); no other page was sent to the model.
    expect(model.requests).toHaveLength(2);
    // The run stays as the other side left it.
    const row = await db.client.query<{ status: string; end_reason: string | null; by: string }>(
      'SELECT status, end_reason, claimed_by AS by FROM manual_scans WHERE id = $1',
      [runId],
    );
    expect(row.rows[0]?.status).toBe(set.includes('failed') ? 'failed' : 'running');
    expect(row.rows[0]?.end_reason).toBe(set.includes('failed') ? 'worker_stopped' : null);
    // Nothing after the page in hand: no halt line, no summary, no skips, no checks.
    expect(out.steps.map((s) => [s.itemKey, s.kind, s.state])).toEqual([
      ['competitor:c-rival', 'list_read', 'done'],
      ['competitor:c-rival', 'item_started', 'done'],
    ]);
    // What was read stays read, as an incomplete scan (nothing removed).
    const recorded = await db.client.query(
      `SELECT complete FROM scan_runs WHERE manual_scan_id = $1`,
      [runId],
    );
    expect(recorded.rows).toEqual([{ complete: false }]);
  });

  it('the month limit counts the month the run was created in, not the month it is read in', async () => {
    await site('rival.test', [CASH]);
    await competitor('c-rival', 'rival.test');
    // Earlier in November the month's runs spent $9.90 of the $10.
    const earlier = await createRun(db.client, {
      items: items('competitor:c-rival'),
      limits: LIMITS,
      now: new Date(Date.UTC(2026, 10, 10, 9)),
    });
    if (!('id' in earlier)) throw new Error('run refused');
    await db.client.query(
      `UPDATE manual_scans SET status = 'done', spent_usd = 9.9 WHERE id = $1`,
      [earlier.id],
    );
    // This run was started on 30 November and the worker reads it on 1 December.
    const created = await createRun(db.client, {
      items: items('competitor:c-rival'),
      limits: LIMITS,
      now: new Date(Date.UTC(2026, 10, 30, 23, 59)),
    });
    if (!('id' in created)) throw new Error('run refused');
    const december = Date.UTC(2026, 11, 1, 0, 5);
    const claimed = await claimQueued(db.client, new Date(december), CLAIMANT);
    if (claimed === undefined) throw new Error('nothing to claim');
    const model = scriptedModel();

    await runManualScan(db.client, { ...deps(model), clock: fakeClock(december) }, claimed, {
      claimant: CLAIMANT,
    });

    const { rows } = await db.client.query<{ status: string; end_reason: string | null }>(
      'SELECT status, end_reason FROM manual_scans WHERE id = $1',
      [created.id],
    );
    expect(rows).toEqual([{ status: 'stopped', end_reason: 'month_limit' }]);
    expect(model.requests).toHaveLength(0);
  });

  it('the compliance step re-checks stale generated promotions too, under the same lock', async () => {
    await db.client.query('TRUNCATE generation_batches CASCADE');
    const generated = parsePromotion({
      name: 'Generated welcome',
      raw_text: 'Generated welcome\nDeposit and get a bonus with 40x wagering.',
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
          wagering_requirement: 40,
        },
      ],
    });
    const { rows: batch } = await db.client.query<{ id: string }>(
      `INSERT INTO generation_batches (settings, created_at)
       VALUES ('{"count":1,"verticals":["casino"],"stance":"conservative"}', now()) RETURNING id`,
    );
    await db.client.query(
      `INSERT INTO generated_promotions (batch_id, position, origin, promotion, reasons, created_at, updated_at)
       VALUES ($1, 0, '{"kind":"starter"}', $2, '[]', now(), now())`,
      [batch[0]?.id, JSON.stringify(generated)],
    );
    try {
      const out = await run(scriptedModel(), items('compliance'), { ruleset: WITH_OWN_RULE });
      expect(of(out.steps, 'compliance').map((s) => s.state)).toEqual(['done']);
      const { rows } = await db.client.query<{ outcome: string }>(
        `SELECT r ->> 'outcome' AS outcome
           FROM generated_compliance_results, jsonb_array_elements(report -> 'results') r
          WHERE r ->> 'rule_id' = 'ACME-INT-001'`,
      );
      expect(rows).toEqual([{ outcome: 'breach' }]);
    } finally {
      await db.client.query('TRUNCATE generation_batches CASCADE');
    }
  });

  it('compliance with no active rules is skipped, never done', async () => {
    await upload('d1');
    const out = await run(scriptedModel(), items('doc:d1', 'compliance', 'comparison'), {
      ruleset: PENDING_ONLY,
    });
    expect(out.run.status).toBe('done');
    expect(of(out.steps, 'compliance').map((s) => [s.kind, s.state, s.data])).toEqual([
      ['compliance', 'skipped', { reason: 'no_active_rules' }],
    ]);
    const results = await db.client.query('SELECT 1 FROM compliance_results');
    expect(results.rows).toEqual([]);
    expect(of(out.steps, 'comparison').map((s) => [s.kind, s.state, s.data])).toEqual([
      ['comparison', 'skipped', { reason: 'no_competitor_promotions' }],
    ]);
  });

  it('a ruleset that cannot be loaded fails the compliance step only; the run still ends', async () => {
    await upload('d1');
    const out = await run(scriptedModel(), items('doc:d1', 'compliance', 'comparison'), {
      rulesetFor: () => Promise.reject(new Error('own rule OWN-900 cannot be read')),
    });
    expect(out.run.status).toBe('done');
    expect(of(out.steps, 'compliance').map((s) => [s.kind, s.state, s.data])).toEqual([
      ['check_failed', 'failed', { failure: 'internal' }],
    ]);
    // The failed load wrote no result and left no transaction or lock open on the connection.
    expect((await db.client.query('SELECT 1 FROM compliance_results')).rows).toEqual([]);
    expect(
      (
        await db.client.query(
          `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()`,
        )
      ).rows,
    ).toEqual([]);
  });

  it('a competitor disabled after start is skipped as not in setup', async () => {
    await site('rival.test', [CASH]);
    await competitor('c-rival', 'rival.test');
    await competitor('c-off', 'off.test');
    await upload('d-gone');
    const out = await run(
      scriptedModel(),
      items('doc:d-gone', 'competitor:c-off', 'competitor:c-rival', 'comparison'),
      {
        before: async () => {
          await db.client.query(
            `UPDATE scan_targets SET enabled = false WHERE competitor_id = 'c-off'`,
          );
          await db.client.query(`DELETE FROM own_sources WHERE id = 'd-gone'`);
        },
      },
    );
    expect(out.run.status).toBe('done');
    for (const key of ['doc:d-gone', 'competitor:c-off'] as const) {
      expect(of(out.steps, key).map((s) => [s.kind, s.state, s.data])).toEqual([
        ['skipped', 'skipped', { reason: 'not_in_setup' }],
      ]);
    }
    expect(of(out.steps, 'competitor:c-rival').at(-1)?.data).toMatchObject({ complete: true });
    expect(of(out.steps, 'comparison').map((s) => s.data)).toEqual([
      { reason: 'no_own_promotions' },
    ]);
  });

  it('promotions of inactive verticals are not stored', async () => {
    const BOOST = promo('boost', 'Weekend Boost', 'casino');
    await site('rival.test', [CASH, BOOST]);
    await competitor('c-rival', 'rival.test');
    const out = await run(scriptedModel(), items('competitor:c-rival'));
    expect(out.run.status).toBe('done');
    const rival = of(out.steps, 'competitor:c-rival');
    expect(rival.filter((s) => s.kind === 'item_started').map((s) => s.data)).toEqual([
      { index: 1, total: 2, name: 'Casino Cashback', end: 'item_parsed', kept: 1, outOfScope: 0 },
      { index: 2, total: 2, name: 'Weekend Boost', end: 'item_parsed', kept: 0, outOfScope: 1 },
    ]);
    expect(rival.at(-1)?.data).toEqual({
      complete: true,
      read: 2,
      unchanged: 0,
      kept: 1,
      outOfScopeKnown: true,
      outOfScope: 1,
    });
    // The sports offer is never stored: not as a promotion, and its list card neither (its own
    // page showed only other products, rule 8).
    expect(await competitorPromotions('c-rival')).toEqual([
      { name: 'Casino Cashback', status: 'active', parsed: true },
    ]);
    const sports = await db.client.query(
      `SELECT 1 FROM competitor_promotions p, jsonb_array_elements(p.promotion -> 'components') c
        WHERE c ->> 'vertical' = 'sports'`,
    );
    expect(sports.rows).toEqual([]);
  });

  it('a card whose unchanged page showed only other products stays left out', async () => {
    const BOOST = promo('boost', 'Weekend Boost', 'casino');
    await site('rival.test', [CASH, BOOST]);
    await competitor('c-rival', 'rival.test');
    await run(scriptedModel(), items('competitor:c-rival'));

    // Second run: both pages unchanged (D11), so none goes to the model.
    const model = scriptedModel();
    const out = await run(model, items('competitor:c-rival'));

    expect(model.requests).toHaveLength(0);
    const rival = of(out.steps, 'competitor:c-rival');
    expect(rival.filter((s) => s.kind === 'item_started').map((s) => s.data['end'])).toEqual([
      'item_unchanged',
      'item_unchanged',
    ]);
    expect(rival.at(-1)?.data).toMatchObject({ complete: true, unchanged: 2 });
    expect(await competitorPromotions('c-rival')).toEqual([
      { name: 'Casino Cashback', status: 'active', parsed: true },
    ]);
  });

  it('a card whose page could not be read keeps the verdict of its last reading', async () => {
    const BOOST = promo('boost', 'Weekend Boost', 'casino');
    const s = await site('rival.test', [CASH, BOOST]);
    await competitor('c-rival', 'rival.test');
    await run(scriptedModel(), items('competitor:c-rival'));

    s.failItem('boost');
    const out = await run(scriptedModel(), items('competitor:c-rival'));

    expect(of(out.steps, 'competitor:c-rival').at(-1)?.data).toMatchObject({ complete: false });
    expect(await competitorPromotions('c-rival')).toEqual([
      { name: 'Casino Cashback', status: 'active', parsed: true },
    ]);
  });

  it('every model call and every page failure is logged for diagnosis, never in a step', async () => {
    const s = await site('rival.test', [CASH, SPINS]);
    await competitor('c-rival', 'rival.test');
    s.failItem('spins');
    const model = scriptedModel();
    const out = await run(model, items('competitor:c-rival'));

    const calls = await db.client.query<{
      item_key: string;
      model: string;
      input_tokens: number;
      output_tokens: number;
      cost_usd: string;
      worst_case: boolean;
    }>(
      `SELECT item_key, model, input_tokens, output_tokens, cost_usd, worst_case
         FROM manual_scan_calls WHERE run_id = $1 ORDER BY id`,
      [out.id],
    );
    expect(calls.rows).toHaveLength(model.requests.length);
    expect(calls.rows.length).toBeGreaterThan(0);
    for (const c of calls.rows) {
      expect(c).toMatchObject({
        item_key: 'competitor:c-rival',
        model: SCAN_PARSER_MODEL,
        input_tokens: 1000,
        output_tokens: 500,
        worst_case: false,
      });
    }
    // The log adds up to the run's spend.
    const logged = calls.rows.reduce((sum, c) => sum + Number(c.cost_usd), 0);
    expect(logged).toBeCloseTo(out.run.spentUsd, 4);

    const failures = await db.client.query<{
      item_key: string;
      failure: string;
      reason: string;
    }>(`SELECT item_key, failure, reason FROM manual_scan_failures WHERE run_id = $1`, [out.id]);
    expect(failures.rows).toEqual([
      {
        item_key: 'competitor:c-rival',
        failure: 'unreadable',
        reason: expect.stringContaining('/promo/spins: '),
      },
    ]);
    // The step keeps the code only.
    const failedStep = of(out.steps, 'competitor:c-rival').find((st) => st.state === 'failed');
    expect(failedStep?.data).toEqual(expect.not.objectContaining({ detail: expect.anything() }));
    expect(JSON.stringify(failedStep?.data)).not.toContain('/promo/spins');
  });

  it('a page read again: only that page is fetched and parsed, the rest stays, nothing is removed', async () => {
    const s = await site('rival.test', [CASH, SPINS, RELOAD]);
    await competitor('c-rival', 'rival.test');
    s.failItem('spins');
    const model = scriptedModel();
    const full = await run(model, items('competitor:c-rival'));
    const failed = of(full.steps, 'competitor:c-rival').find((st) => st.state === 'failed');
    const index = failed?.data['index'];
    if (typeof index !== 'number') throw new Error('no failed page');
    const url = await db.client.query<{ page_url: string }>(
      'SELECT page_url FROM manual_scan_failures WHERE run_id = $1',
      [full.id],
    );
    expect(url.rows[0]?.page_url).toMatch(/\/promo\/spins$/);
    await db.client.query("UPDATE manual_scans SET status = 'done' WHERE id = $1", [full.id]);

    s.failItem('spins', false);
    const calls = model.requests.length;
    const again = await run(model, [
      { key: 'competitor:c-rival', learn: false, retry: { of: full.id, index } },
    ]);
    // One page parsed (two passes at most), the others neither fetched nor parsed again.
    const itemSteps = of(again.steps, 'competitor:c-rival').filter(
      (st) => st.kind === 'item_started',
    );
    expect(itemSteps).toHaveLength(1);
    expect(itemSteps[0]).toMatchObject({ state: 'done', data: { index, end: 'item_parsed' } });
    expect(model.requests.length - calls).toBeLessThanOrEqual(2);
    expect(model.requests.slice(calls).every((r) => r.user.includes('Friday Spins'))).toBe(true);
    // Incomplete by design: the two promotions on pages not read now stay active.
    expect(await competitorPromotions('c-rival')).toEqual([
      { name: 'Casino Cashback', status: 'active', parsed: true },
      { name: 'Friday Spins', status: 'active', parsed: true },
      { name: 'Monday Reload', status: 'active', parsed: true },
    ]);
  });

  it('a page to read again whose address was not kept is skipped with its reason', async () => {
    await site('rival.test', [CASH]);
    await competitor('c-rival', 'rival.test');
    const full = await run(scriptedModel(), items('competitor:c-rival'));
    await db.client.query("UPDATE manual_scans SET status = 'done' WHERE id = $1", [full.id]);
    const again = await run(scriptedModel(), [
      { key: 'competitor:c-rival', learn: false, retry: { of: full.id, index: 5 } },
    ]);
    expect(of(again.steps, 'competitor:c-rival').map((st) => [st.kind, st.data['reason']])).toEqual(
      [['skipped', 'retry_unknown']],
    );
  });

  it('a card whose page gave no promotion at all is kept: no evidence it is another product', async () => {
    const EMPTY = promo('empty', 'Empty Offer', 'casino');
    await site('rival.test', [CASH, EMPTY]);
    await competitor('c-rival', 'rival.test');
    const out = await run(scriptedModel(), items('competitor:c-rival'));

    const rival = of(out.steps, 'competitor:c-rival');
    expect(rival.filter((s) => s.kind === 'item_started').map((s) => s.data)).toEqual([
      { index: 1, total: 2, name: 'Casino Cashback', end: 'item_parsed', kept: 1, outOfScope: 0 },
      { index: 2, total: 2, name: 'Empty Offer', end: 'item_parsed', kept: 0, outOfScope: 0 },
    ]);
    expect(await competitorPromotions('c-rival')).toEqual([
      { name: 'Casino Cashback', status: 'active', parsed: true },
      { name: 'Empty Offer', status: 'active', parsed: false },
    ]);
  });

  it('a failed or skipped learning, an unlearned site and a busy site are skipped with their reason', async () => {
    await website();
    await site('rival.test', [CASH]);
    await competitor('c-rival', 'rival.test');
    await competitor('c-ext', 'ext.test');
    await competitor('c-new', 'new.test');
    await upload('d1');
    const other = await db.connect();
    closers.push(() => other.end());
    const keys: RunItem[] = [
      { key: 'own-website', learn: true },
      { key: 'competitor:c-ext', learn: true },
      { key: 'competitor:c-new', learn: false },
      { key: 'competitor:c-rival', learn: false },
      { key: 'doc:d1', learn: false },
    ];
    let out: Awaited<ReturnType<typeof run>> | undefined;
    await withCompetitorLock(other, 'c-rival', async () => {
      out = await run(scriptedModel(), keys, {
        before: async (id) => {
          const at = new Date(NOW);
          await markLearned(db.client, id, 'own-website', { kind: 'failed', reason: 'x' }, at);
          await markLearned(
            db.client,
            id,
            'competitor:c-ext',
            { kind: 'skipped', reason: 'needs_extension' },
            at,
          );
        },
      });
    });
    if (out === undefined) throw new Error('no run');
    const read = out.steps.filter((s) => s.phase === 'read');
    expect(read.map((s) => [s.itemKey, s.kind, s.state, s.data])).toEqual([
      ['own-website', 'skipped', 'skipped', { reason: 'learning_failed' }],
      ['competitor:c-ext', 'skipped', 'skipped', { reason: 'needs_extension' }],
      ['competitor:c-new', 'skipped', 'skipped', { reason: 'not_learned' }],
      ['competitor:c-rival', 'skipped', 'skipped', { reason: 'busy' }],
      ['doc:d1', 'document_read', 'done', { promotions: 2 }],
    ]);
    expect(out.run.status).toBe('done');
  });

  it('an unexpected error in one source fails that source only, and the next is read', async () => {
    await website('not a url');
    await upload('d1');
    const out = await run(scriptedModel(), items('own-website', 'doc:d1'));
    expect(out.steps.map((s) => [s.itemKey, s.kind, s.state, s.data])).toEqual([
      ['own-website', 'source_failed', 'failed', { failure: 'internal' }],
      ['doc:d1', 'document_read', 'done', { promotions: 2 }],
    ]);
    expect(out.run.status).toBe('done');
  });

  it('a document that cannot be read fails with a code, never its error text', async () => {
    await upload('d-bad', 'Name,Product\n');
    const out = await run(scriptedModel(), items('doc:d-bad'));
    expect(out.steps.map((s) => [s.kind, s.state, s.data])).toEqual([
      ['document_read', 'failed', { failure: 'read_failed' }],
    ]);
  });
});
