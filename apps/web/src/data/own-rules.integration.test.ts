import { rulesetVersion } from '@betpromo/compliance';
import type { ComplianceReport } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import type { Flag } from '@betpromo/compliance';
import type { Client } from 'pg';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FlagCard, jurisdictionText } from '../app/(app)/compliance/flag-card.tsx';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import type { RuleForm } from '../own-rules/kinds.ts';
import { recheckStale } from './compliance-store.ts';
import { loadCompliance } from './compliance.ts';
import { loadOwnRuleViews, loadOwnRules } from './own-rules.ts';
import {
  bundledRuleset,
  currentRuleset,
  loadWorkspaceRuleset,
  withLatestRuleset,
} from './ruleset.ts';
import { recheckOwnPromotions, removeOwnRule, saveOwnRule, saveProducts } from './settings.ts';
import { loadWorkspace } from './workspace.ts';

/**
 * The operator's own rules on real Postgres (design 2026-12-01, "Own rules"): add, edit and delete
 * with `OWN-NNN` ids that are never reused, every own promotion re-checked after each change, and
 * the ruleset version following the rules.
 */
const NOW = new Date('2026-12-01T10:00:00Z');
const CTX = { userId: 'u-1', now: NOW } as const;

const WAGERING_35: RuleForm = {
  kind: 'max_wagering',
  text: 'We never exceed 35x wagering.',
  products: 'all',
  severity: 'hard',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  max: '35',
  basis: '',
  scope: '',
};

let client: Client;
let connect: () => Promise<Client>;
let drop: () => Promise<void>;

beforeAll(async () => {
  ({ client, connect, drop } = await freshDatabase('betpromo_s10c_own_rules'));
  await client.query(
    `INSERT INTO users (id, email, password_hash, created_at)
     VALUES ('u-1', 'owner@acme.example', 'scrypt$x', now())`,
  );
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino","live_casino"]', '["UKGC"]', now())`,
  );
  // An own promotion that states 40x wagering on the bonus.
  const promotion = parsePromotion({
    name: 'Welcome offer',
    raw_text: 'Welcome offer\n100% bonus up to 200. 40x wagering on the bonus.',
    components: [
      { vertical: 'casino', logic: {}, wagering_requirement: 40, wagering_applies_to: 'bonus' },
    ],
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

async function storedReport(): Promise<ComplianceReport & { ruleset_version: string }> {
  const { rows } = await client.query<{ report: ComplianceReport; ruleset_version: string }>(
    `SELECT report, ruleset_version FROM compliance_results WHERE promotion_id = 'own-1'`,
  );
  const row = rows[0];
  if (row === undefined) throw new Error('no stored result for own-1');
  return { ...row.report, ruleset_version: row.ruleset_version };
}

describe('own rules', () => {
  it('starts with no own rules: the ruleset is the bundled one', async () => {
    expect(await loadOwnRules(client)).toEqual({ rules: [], unreadable: [] });
    expect(rulesetVersion(await currentRuleset(client))).toBe(rulesetVersion(bundledRuleset()));
  });

  it('saving a 35x rule makes the 40x promotion a breach of that rule, cited', async () => {
    const before = rulesetVersion(await currentRuleset(client));
    const saved = await saveOwnRule(client, { form: WAGERING_35 }, CTX);
    expect(saved).toEqual({ ok: true, id: 'OWN-001', rechecked: true });

    const [rule] = (await loadOwnRules(client)).rules;
    expect(rule).toMatchObject({
      id: 'OWN-001',
      jurisdiction: 'internal',
      template: 'MAX_WAGERING',
      value: { max: 35 },
      status: 'active',
      verified_on: '2026-12-01',
      verified_by: 'owner@acme.example',
    });

    const after = rulesetVersion(await currentRuleset(client));
    expect(after).not.toBe(before);
    const report = await storedReport();
    expect(report.ruleset_version).toBe(after);
    const result = report.results.find((r) => r.rule_id === 'OWN-001');
    expect(result).toMatchObject({
      outcome: 'breach',
      jurisdiction: 'internal',
      severity: 'hard',
      citation: { document: 'Acme promotional policy v3', url: 'https://acme.example/policy' },
    });
  });

  it('editing the rule keeps its id, changes the version and re-checks', async () => {
    const before = rulesetVersion(await currentRuleset(client));
    const saved = await saveOwnRule(
      client,
      { id: 'OWN-001', form: { ...WAGERING_35, max: '50', text: 'We never exceed 50x.' } },
      CTX,
    );
    expect(saved).toEqual({ ok: true, id: 'OWN-001', rechecked: true });
    const after = rulesetVersion(await currentRuleset(client));
    expect(after).not.toBe(before);
    const report = await storedReport();
    expect(report.ruleset_version).toBe(after);
    expect(report.results.find((r) => r.rule_id === 'OWN-001')?.outcome).toBe('no_breach');
    const views = await loadOwnRuleViews(client);
    expect(views).toMatchObject({
      rules: [{ id: 'OWN-001', kind: 'max_wagering', form: { max: '50' } }],
      unreadable: [],
    });
  });

  it('deleting the rule makes the result no longer a breach of it', async () => {
    await saveOwnRule(client, { id: 'OWN-001', form: WAGERING_35 }, CTX);
    expect((await storedReport()).results.some((r) => r.outcome === 'breach')).toBe(true);
    expect(await removeOwnRule(client, 'OWN-001', NOW)).toEqual({ ok: true, rechecked: true });
    expect(await loadOwnRules(client)).toEqual({ rules: [], unreadable: [] });
    const report = await storedReport();
    expect(report.results.some((r) => r.rule_id === 'OWN-001')).toBe(false);
    expect(report.results.some((r) => r.outcome === 'breach')).toBe(false);
    expect(report.ruleset_version).toBe(rulesetVersion(bundledRuleset()));
  });

  it('never reuses an id after a delete', async () => {
    const saved = await saveOwnRule(client, { form: WAGERING_35 }, CTX);
    expect(saved).toMatchObject({ ok: true, id: 'OWN-002' });
    expect(await removeOwnRule(client, 'OWN-002', NOW)).toMatchObject({ ok: true });
    expect(await saveOwnRule(client, { form: WAGERING_35 }, CTX)).toMatchObject({
      ok: true,
      id: 'OWN-003',
    });
  });

  it('refuses a wrong form, an unknown rule and an unknown account, writing nothing', async () => {
    const count = (await loadOwnRules(client)).rules.length;
    expect(
      await saveOwnRule(client, { form: { ...WAGERING_35, max: 'lots', url: 'policy' } }, CTX),
    ).toMatchObject({ ok: false, reason: 'invalid', errors: { max: expect.any(String) } });
    expect(await saveOwnRule(client, { form: { kind: 'SINGLE_PRODUCT' } }, CTX)).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
    expect(await saveOwnRule(client, { id: 'OWN-999', form: WAGERING_35 }, CTX)).toEqual({
      ok: false,
      reason: 'not_found',
    });
    expect(
      await saveOwnRule(client, { form: WAGERING_35 }, { userId: 'nobody', now: NOW }),
    ).toEqual({ ok: false, reason: 'no_account' });
    expect(await removeOwnRule(client, 'OWN-999', NOW)).toEqual({ ok: false });
    expect((await loadOwnRules(client)).rules).toHaveLength(count);
    // A refused form takes no id: the next rule gets the next number.
    expect(await saveOwnRule(client, { form: WAGERING_35 }, CTX)).toMatchObject({ id: 'OWN-004' });
  });

  it('skips a stored record the rule schema does not accept, naming it, and keeps the rest', async () => {
    const good = (await loadOwnRules(client)).rules.map((r) => r.id);
    await client.query(
      `INSERT INTO own_rules (id, record, created_at, updated_at)
       VALUES ('OWN-900', '{"id":"OWN-900","template":"MAX_WAGERING"}', now(), now())`,
    );
    try {
      const own = await loadOwnRules(client);
      expect(own.unreadable).toEqual(['OWN-900']);
      expect(own.rules.map((r) => r.id)).toEqual(good);
      // The ruleset still loads, without it, and says which rule it left out.
      const { ruleset, unreadable } = await loadWorkspaceRuleset(client);
      expect(unreadable).toEqual(['OWN-900']);
      expect(ruleset.rules.some((r) => r.id === 'OWN-900')).toBe(false);
      expect(rulesetVersion(await currentRuleset(client))).toBe(rulesetVersion(ruleset));
      // The settings table lists it as unreadable, and a save still re-checks.
      expect((await loadOwnRuleViews(client)).unreadable).toEqual(['OWN-900']);
      expect(await saveOwnRule(client, { form: WAGERING_35 }, CTX)).toMatchObject({
        ok: true,
        rechecked: true,
      });
      // It can be deleted like any rule.
      expect(await removeOwnRule(client, 'OWN-900', NOW)).toEqual({ ok: true, rechecked: true });
      expect((await loadOwnRules(client)).unreadable).toEqual([]);
    } finally {
      await client.query(`DELETE FROM own_rules WHERE id = 'OWN-900'`);
    }
  });
});

describe('own rules: a product removed after the rule was saved', () => {
  it('keeps the removed product on the rule, so the rule can still be edited', async () => {
    const saved = await saveOwnRule(
      client,
      { form: { ...WAGERING_35, products: ['live_casino'] } },
      CTX,
    );
    if (!saved.ok) throw new Error('save failed');
    expect(await saveProducts(client, ['casino'], NOW)).toEqual({ ok: true });
    try {
      const edited = await saveOwnRule(
        client,
        { id: saved.id, form: { ...WAGERING_35, products: ['live_casino'], text: 'Max 35x.' } },
        CTX,
      );
      expect(edited).toMatchObject({ ok: true, id: saved.id });
      // A product neither offered nor on the rule is still refused.
      expect(
        await saveOwnRule(client, { form: { ...WAGERING_35, products: ['live_casino'] } }, CTX),
      ).toMatchObject({ ok: false, reason: 'invalid', errors: { products: expect.any(String) } });
    } finally {
      await saveProducts(client, ['casino', 'live_casino'], NOW);
      await removeOwnRule(client, saved.id, NOW);
    }
  });
});

describe('own rules: re-checks never leave an older ruleset behind', () => {
  /**
   * Gives session `pid` up to 2 s to reach the re-check lock and wait there. Without the lock it
   * never waits; the assertions on the stored result then show what went wrong.
   */
  async function untilWaiting(pid: number): Promise<void> {
    for (let i = 0; i < 40; i += 1) {
      const { rows } = await client.query<{ w: string | null }>(
        'SELECT wait_event_type AS w FROM pg_stat_activity WHERE pid = $1',
        [pid],
      );
      if (rows[0]?.w === 'Lock') return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  it('a scan re-checking with the ruleset it loaded cannot undo a rule saved meanwhile', async () => {
    await client.query('DELETE FROM own_rules');
    await recheckOwnPromotions(client, NOW);
    const worker = await connect();
    const web = await connect();
    try {
      const { rows } = await web.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
      let release: () => void = () => undefined;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let entered: () => void = () => undefined;
      const inside = new Promise<void>((resolve) => {
        entered = resolve;
      });
      // A manual scan's compliance step: it holds the lock and has loaded the ruleset (no own
      // rule yet), and re-checks only after the rule below is saved.
      const scan = withLatestRuleset(worker, async (ruleset) => {
        entered();
        await gate;
        return recheckStale(worker, { ruleset, today: '2026-12-01' });
      });
      await inside;
      // The operator saves a rule meanwhile: it is stored, and its re-check waits for the scan's.
      const saving = saveOwnRule(web, { form: WAGERING_35 }, CTX);
      await untilWaiting(rows[0]?.pid ?? 0);
      release();
      await scan;
      const saved = await saving;
      if (!saved.ok) throw new Error('save failed');
      expect(saved.rechecked).toBe(true);
      // The stored result is the one of the newest ruleset, with the new rule's flag.
      const report = await storedReport();
      expect(report.ruleset_version).toBe(rulesetVersion(await currentRuleset(client)));
      expect(report.ruleset_version).not.toBe(rulesetVersion(bundledRuleset()));
      expect(report.results.find((r) => r.rule_id === saved.id)?.outcome).toBe('breach');
    } finally {
      await worker.end();
      await web.end();
    }
  });
});

describe('/compliance data with an own rule', () => {
  it('shows a saved own rule as a flag with its OWN- id, "Your rule" and the policy link', async () => {
    await client.query('DELETE FROM own_rules');
    const saved = await saveOwnRule(client, { form: WAGERING_35 }, CTX);
    if (!saved.ok) throw new Error('save failed');
    expect(saved.id).toMatch(/^OWN-\d{3}$/);
    // What the /compliance page loads.
    const workspace = await loadWorkspace(client);
    if (workspace === undefined) throw new Error('no workspace');
    const { ruleset } = await loadWorkspaceRuleset(client);
    const { items, flags } = await loadCompliance(client, workspace, rulesetVersion(ruleset));
    expect(flags).toBe(1);
    expect(items[0]?.state).toBe('current');
    const flag = items[0]?.report?.results.find((r): r is Flag => r.outcome === 'breach');
    expect(flag).toMatchObject({
      rule_id: saved.id,
      jurisdiction: 'internal',
      citation: { document: 'Acme promotional policy v3', url: 'https://acme.example/policy' },
    });
    if (flag === undefined) throw new Error('no flag');
    expect(jurisdictionText(flag.jurisdiction)).toBe('Your rule');
    const html = renderToStaticMarkup(createElement(FlagCard, { flag }));
    expect(html).toContain(saved.id);
    expect(html).toContain('Your rule');
    expect(html).toContain('href="https://acme.example/policy"');
    await removeOwnRule(client, saved.id, NOW);
  });
});
