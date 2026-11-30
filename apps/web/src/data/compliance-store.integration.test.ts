import {
  bundledCategoryMap,
  bundledRegulatoryRules,
  loadRuleset,
  rulesetVersion,
} from '@betpromo/compliance';
import type { JudgeFactory } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { checkOwnPromotion, recheckStale } from './compliance-store.ts';

const throwingJudge: JudgeFactory = () => {
  throw new Error('the judge must not be reached');
};
const ruleset = loadRuleset({
  regulatory: bundledRegulatoryRules(),
  categories: bundledCategoryMap(),
});
const deps = { ruleset, today: '2026-11-30', judge: throwingJudge };

let client: Client;
let drop: () => Promise<void>;

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10b_compliance'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '["UKGC","Curacao"]', now())`,
  );
  const promotion = parsePromotion({
    name: 'Welcome offer',
    raw_text: 'Welcome offer\nDeposit and play.',
    components: [{ vertical: 'casino', logic: {} }],
  });
  await client.query(
    `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
     VALUES ('own-1', 'website', 'https://acme.example/promos', $1, now(), now())`,
    [JSON.stringify(promotion)],
  );
});

afterAll(async () => {
  await drop();
});

describe('checkOwnPromotion', () => {
  it('stores a report with honest coverage and never reaches the judge', async () => {
    const report = await checkOwnPromotion(client, 'own-1', deps);
    expect(report.coverage).toMatchObject([
      { jurisdiction: 'UKGC', status: 'not_covered', reason: 'rules_pending_review' },
      { jurisdiction: 'Curacao', status: 'not_covered', reason: 'no_ruleset' },
    ]);
    const { rows } = await client.query(
      `SELECT to_char(observed_on, 'YYYY-MM-DD') AS observed_on, ruleset_version, jurisdictions, report
       FROM compliance_results WHERE promotion_id = 'own-1'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].observed_on).toBe('2026-11-30');
    expect(rows[0].ruleset_version).toBe(rulesetVersion(ruleset));
    // Stored as a set: sorted, so the workspace order does not make a result stale.
    expect(rows[0].jurisdictions).toEqual(['Curacao', 'UKGC']);
    expect(rows[0].report).toEqual(JSON.parse(JSON.stringify(report)));
  });

  it('rejects an unknown promotion', async () => {
    await expect(checkOwnPromotion(client, 'nope', deps)).rejects.toThrow(/nope/);
  });
});

describe('recheckStale', () => {
  it('re-checks when the workspace jurisdictions change, then finds nothing stale', async () => {
    expect(await recheckStale(client, deps)).toEqual({ checked: 0 });
    await client.query(`UPDATE workspace SET jurisdictions = '["MGA"]'`);
    expect(await recheckStale(client, deps)).toEqual({ checked: 1 });
    expect(await recheckStale(client, deps)).toEqual({ checked: 0 });
    const { rows } = await client.query(
      `SELECT jurisdictions FROM compliance_results WHERE promotion_id = 'own-1'`,
    );
    expect(rows[0].jurisdictions).toEqual(['MGA']);
  });

  it('checks a promotion that has no result yet', async () => {
    await client.query(
      `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
       SELECT 'own-2', source, source_ref, promotion, now(), now() FROM own_promotions WHERE id = 'own-1'`,
    );
    expect(await recheckStale(client, deps)).toEqual({ checked: 1 });
  });

  it('does not re-check the same jurisdictions in another order', async () => {
    await client.query(`UPDATE workspace SET jurisdictions = '["UKGC","MGA"]'`);
    expect(await recheckStale(client, deps)).toEqual({ checked: 2 });
    await client.query(`UPDATE workspace SET jurisdictions = '["MGA","UKGC"]'`);
    expect(await recheckStale(client, deps)).toEqual({ checked: 0 });
  });

  it('re-checks a result made under another ruleset version', async () => {
    await client.query(
      `UPDATE compliance_results SET ruleset_version = 'x' WHERE promotion_id = 'own-1'`,
    );
    expect(await recheckStale(client, deps)).toEqual({ checked: 1 });
    const { rows } = await client.query(
      `SELECT ruleset_version FROM compliance_results WHERE promotion_id = 'own-1'`,
    );
    expect(rows[0].ruleset_version).toBe(rulesetVersion(ruleset));
    expect(await recheckStale(client, deps)).toEqual({ checked: 0 });
  });

  it('re-checks a promotion edited after its result was made', async () => {
    expect(await recheckStale(client, deps)).toEqual({ checked: 0 });
    // An edit now, after the stored check; the re-check that follows is later still.
    await client.query(`UPDATE own_promotions SET updated_at = now() WHERE id = 'own-1'`);
    const { rows } = await client.query<{ stale: boolean }>(
      `SELECT r.checked_at < p.updated_at AS stale
         FROM compliance_results r JOIN own_promotions p ON p.id = r.promotion_id
        WHERE p.id = 'own-1'`,
    );
    expect(rows[0]?.stale).toBe(true);
    expect(await recheckStale(client, deps)).toEqual({ checked: 1 });
    expect(await recheckStale(client, deps)).toEqual({ checked: 0 });
  });
});
