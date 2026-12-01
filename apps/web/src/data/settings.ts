/**
 * Settings writes (S10c, design brief screen 18), server-only: adding and removing a competitor
 * after onboarding, changing the product mix, the re-scan notice a product change raises (spec
 * stage 02, decision 24), and the operator's own compliance rules, saved with a re-check of every
 * own promotion. Relative imports only in this folder: scripts load it.
 */
import type { Product, Vertical } from '@betpromo/domain';
import { MVP_PRODUCTS, activeVerticals } from '@betpromo/domain';
import { inTransaction } from '@betpromo/identity';
import type { ClientBase } from 'pg';
// Relative path on purpose: the worker's package entry pulls in Playwright and the parser.
import type { saveTarget } from '../../../worker/src/targets.ts';
import { normaliseCompetitor } from '../onboarding/domain.ts';
import type { FormErrors } from '../own-rules/kinds.ts';
import { MESSAGES, ruleFormSchema, toRuleRecord } from '../own-rules/record.ts';
import { recheckStale } from './compliance-store.ts';
import { recheckStaleGenerated } from './generation-store.ts';
import {
  deleteOwnRule,
  insertOwnRule,
  loadOwnRule,
  nextOwnRuleId,
  updateOwnRule,
} from './own-rules.ts';
import { withLatestRuleset } from './ruleset.ts';
import { loadWorkspace } from './workspace.ts';

export type AddCompetitorResult =
  | { readonly ok: true; readonly domain: string }
  | { readonly ok: false; readonly reason: 'no_workspace' | 'limit' | 'duplicate' | 'own_website' }
  | { readonly ok: false; readonly reason: 'invalid'; readonly message: string };

export interface AddCompetitorDeps {
  readonly saveTarget: typeof saveTarget;
  newId(): string;
}

const domainOf = (url: string | null): string | undefined => {
  if (url === null) return undefined;
  const parsed = normaliseCompetitor(url);
  return parsed.ok ? parsed.domain : undefined;
};

/**
 * Adds one competitor promotions page, as onboarding's create does (one scan target with the
 * operator's verticals and one learning row). Nothing is queued: the next scan learns and reads it.
 * The workspace row is locked, so two adds at once cannot pass the competitor limit together.
 */
export async function addCompetitor(
  client: ClientBase,
  raw: string,
  deps: AddCompetitorDeps,
): Promise<AddCompetitorResult> {
  const parsed = normaliseCompetitor(raw);
  if (!parsed.ok) return { ok: false, reason: 'invalid', message: parsed.message };
  return inTransaction(client, async (): Promise<AddCompetitorResult> => {
    const { rows } = await client.query<{
      products: Product[];
      website: string | null;
      competitor_limit: number;
    }>(`SELECT products, website, competitor_limit FROM workspace WHERE id = 'default' FOR UPDATE`);
    const workspace = rows[0];
    if (workspace === undefined) return { ok: false, reason: 'no_workspace' };
    const { rows: targets } = await client.query<{ domain: string }>(
      'SELECT domain FROM scan_targets WHERE enabled',
    );
    if (targets.some((t) => t.domain === parsed.domain)) return { ok: false, reason: 'duplicate' };
    if (domainOf(workspace.website) === parsed.domain) return { ok: false, reason: 'own_website' };
    if (targets.length >= workspace.competitor_limit) return { ok: false, reason: 'limit' };
    const competitorId = `c-${deps.newId()}`;
    await deps.saveTarget(client, {
      competitor_id: competitorId,
      domain: parsed.domain,
      active_verticals: [...activeVerticals(workspace.products)],
      egress: { kind: 'direct' },
    });
    await client.query('INSERT INTO competitor_learning (competitor_id, url) VALUES ($1, $2)', [
      competitorId,
      parsed.url,
    ]);
    return { ok: true, domain: parsed.domain };
  });
}

export type SaveProductsResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'no_workspace' | 'invalid' };

const isMvpProduct = (p: unknown): p is Product =>
  typeof p === 'string' && (MVP_PRODUCTS as readonly string[]).includes(p);

/**
 * Changes the product mix. Every competitor's scan target takes the new verticals, so a removed
 * product's vertical is no longer read and its data stops being shown, with no notice. An added
 * product joins the re-scan notice (`loadRescanNotice`) and restarts its clock: only a scan
 * created after this change reads the new vertical. A product removed again leaves the notice.
 */
export async function saveProducts(
  client: ClientBase,
  products: readonly unknown[],
  now: Date,
): Promise<SaveProductsResult> {
  if (
    products.length === 0 ||
    !products.every(isMvpProduct) ||
    new Set(products).size !== products.length
  ) {
    return { ok: false, reason: 'invalid' };
  }
  // The catalogue's order, whatever order the request lists them in.
  const next = MVP_PRODUCTS.filter((p) => products.includes(p));
  return inTransaction(client, async (): Promise<SaveProductsResult> => {
    const { rows } = await client.query<{ products: Product[] }>(
      `SELECT products FROM workspace WHERE id = 'default' FOR UPDATE`,
    );
    const workspace = rows[0];
    if (workspace === undefined) return { ok: false, reason: 'no_workspace' };
    const added = next.filter((p) => !workspace.products.includes(p));
    const pending = (await loadRescanNotice(client))?.products ?? [];
    const waiting = next.filter((p) => added.includes(p) || pending.includes(p));
    await client.query(
      `UPDATE workspace
          SET products = $1,
              rescan_products = $2,
              rescan_since = CASE WHEN $3::boolean THEN $4::timestamptz
                                  WHEN $5::boolean THEN rescan_since END
        WHERE id = 'default'`,
      [JSON.stringify(next), JSON.stringify(waiting), added.length > 0, now, waiting.length > 0],
    );
    await client.query('UPDATE scan_targets SET active_verticals = $1', [
      JSON.stringify([...activeVerticals(next)]),
    ]);
    return { ok: true };
  });
}

export interface RescanNotice {
  /** Changes with every product change that adds one, so a dismissal never hides a newer one. */
  readonly id: string;
  /** The added products competitors have not been read for, in catalogue order. */
  readonly products: readonly Product[];
}

/**
 * The re-scan notice (spec stage 02): the products added in settings while no manual scan created
 * at or after the change has finished. Absent when there is none.
 */
export async function loadRescanNotice(client: ClientBase): Promise<RescanNotice | undefined> {
  const { rows } = await client.query<{ products: Product[]; since: Date }>(
    `SELECT w.rescan_products AS products, w.rescan_since AS since
       FROM workspace w
      WHERE w.id = 'default'
        AND w.rescan_since IS NOT NULL
        AND jsonb_array_length(w.rescan_products) > 0
        AND NOT EXISTS (SELECT 1 FROM manual_scans s
                         WHERE s.status = 'done' AND s.created_at >= w.rescan_since)`,
  );
  const row = rows[0];
  if (row === undefined) return undefined;
  return {
    id: `rescan-${String(row.since.getTime())}`,
    products: MVP_PRODUCTS.filter((p) => row.products.includes(p)),
  };
}

// --- The operator's own compliance rules ---------------------------------------------------------

/** YYYY-MM-DD of `now` (UTC), the date a check counts as observed and a rule as verified. */
const dayOf = (now: Date): string => now.toISOString().slice(0, 10);

/**
 * Re-checks every own promotion against the workspace ruleset (bundled rules and own rules). Only
 * mechanical rules can run without a model and no judge is passed, so this costs nothing; a rule
 * that needs a model stays not assessed.
 *
 * Under the re-check lock, with the ruleset loaded inside it (`withLatestRuleset`), so a manual
 * scan's compliance step or another save running at the same time never leaves results of an
 * older ruleset behind. Any other ruleset-dependent re-check belongs inside the same callback.
 */
export async function recheckOwnPromotions(
  client: ClientBase,
  now: Date,
): Promise<{ readonly checked: number }> {
  return withLatestRuleset(client, async (ruleset) => {
    // G5 follow-up: no judge is passed. Once gate G5 activates judgement rules, this re-check
    // would replace a judged result with "not assessed" for every own promotion whose ruleset
    // version changed; it must then pass the judge (or keep judged results) before it ships.
    const own = await recheckStale(client, { ruleset, today: dayOf(now) });
    await recheckStaleGenerated(client, { ruleset, today: dayOf(now), now });
    return own;
  });
}

export type SaveRuleResult =
  | { readonly ok: true; readonly id: string; readonly rechecked: boolean }
  | { readonly ok: false; readonly reason: 'invalid'; readonly errors: FormErrors }
  | { readonly ok: false; readonly reason: 'no_workspace' | 'no_account' | 'not_found' };

async function accountEmail(client: ClientBase, userId: string): Promise<string | undefined> {
  const { rows } = await client.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [
    userId,
  ]);
  return rows[0]?.email;
}

/** After a rule change: re-check, and say whether it worked (the rule is saved either way). */
async function recheckAfterChange(client: ClientBase, now: Date): Promise<boolean> {
  try {
    await recheckOwnPromotions(client, now);
    return true;
  } catch (error) {
    // The results stay stale, so the screens show the promotions as not checked, never as passed.
    console.error('own rules: the re-check after a change failed', error);
    return false;
  }
}

/**
 * Adds an own rule (`id` absent) or replaces one, then re-checks every own promotion. The form is
 * untrusted input (a server action is a public endpoint): it is parsed, mapped to a rule record
 * and validated with the rule schema before anything is written. A new rule takes the next
 * `OWN-NNN` id only once its form is valid. `verified_on` is the save date and `verified_by` the
 * signed-in account's email.
 */
export async function saveOwnRule(
  client: ClientBase,
  input: { readonly id?: string; readonly form: unknown },
  ctx: { readonly userId: string; readonly now: Date },
): Promise<SaveRuleResult> {
  const form = ruleFormSchema.safeParse(input.form);
  if (!form.success) return { ok: false, reason: 'invalid', errors: { form: MESSAGES.form } };
  const workspace = await loadWorkspace(client);
  if (workspace === undefined) return { ok: false, reason: 'no_workspace' };
  const email = await accountEmail(client, ctx.userId);
  if (email === undefined) return { ok: false, reason: 'no_account' };
  const stored = input.id === undefined ? undefined : await loadOwnRule(client, input.id);
  if (input.id !== undefined && stored === undefined) return { ok: false, reason: 'not_found' };
  // A product removed from the mix after the rule was saved may stay on it.
  const kept =
    stored === undefined || stored.verticals === 'all'
      ? []
      : stored.verticals.filter((v): v is Vertical => v !== 'multi');
  const meta = { id: input.id ?? 'OWN-0', today: dayOf(ctx.now), email };
  const mapped = toRuleRecord(form.data, meta, workspace.verticals, kept);
  if (!mapped.ok) return { ok: false, reason: 'invalid', errors: mapped.errors };

  let id: string;
  if (input.id === undefined) {
    id = await nextOwnRuleId(client);
    await insertOwnRule(client, { ...mapped.rule, id }, ctx.now);
  } else {
    id = input.id;
    if (!(await updateOwnRule(client, mapped.rule, ctx.now))) {
      return { ok: false, reason: 'not_found' };
    }
  }
  return { ok: true, id, rechecked: await recheckAfterChange(client, ctx.now) };
}

/** Deletes an own rule, then re-checks every own promotion without it. */
export async function removeOwnRule(
  client: ClientBase,
  id: string,
  now: Date,
): Promise<{ readonly ok: true; readonly rechecked: boolean } | { readonly ok: false }> {
  if (!(await deleteOwnRule(client, id))) return { ok: false };
  return { ok: true, rechecked: await recheckAfterChange(client, now) };
}

// --- Removing a competitor (decisions 22 and 25) -------------------------------------------------

/** What removing one competitor destroys, as the confirmation dialog names it. */
export interface CompetitorRemoval {
  readonly id: string;
  readonly domain: string;
  /** Every stored promotion of the competitor, read or seen only on a list. */
  readonly promotions: number;
  /** Every recorded change of the competitor's promotions. */
  readonly changes: number;
  /** When its history starts: the start of its first recorded scan. Absent: never scanned. */
  readonly historyStart?: Date;
}

export async function loadCompetitorRemovals(client: ClientBase): Promise<CompetitorRemoval[]> {
  const { rows } = await client.query<{
    competitor_id: string;
    domain: string;
    promotions: number;
    changes: number;
    history_start: Date | null;
  }>(
    `SELECT t.competitor_id, t.domain,
            (SELECT count(*) FROM competitor_promotions p
              WHERE p.competitor_id = t.competitor_id)::int AS promotions,
            (SELECT count(*) FROM promotion_changes c
              WHERE c.competitor_id = t.competitor_id)::int AS changes,
            (SELECT min(s.started_at) FROM scan_runs s
              WHERE s.competitor_id = t.competitor_id) AS history_start
       FROM scan_targets t
      WHERE t.enabled
      ORDER BY t.domain COLLATE "C", t.competitor_id COLLATE "C"`,
  );
  return rows.map((row) => ({
    id: row.competitor_id,
    domain: row.domain,
    promotions: row.promotions,
    changes: row.changes,
    ...(row.history_start === null ? {} : { historyStart: row.history_start }),
  }));
}

export type RemoveCompetitorResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: 'not_found' | 'scan_running' };

/**
 * Removes a competitor for good (decision 22: a hard delete, no archive): its promotions, recorded
 * changes, nightly scan runs and jobs, pages, learning row and scan target. Refused while a scan
 * runs, so a worker never writes rows for a competitor that is gone. The site's learned reading
 * plan (`site_manifests`, `resource_health`) is kept: it belongs to the site, not to the
 * operator's history, and is learned again anyway if it no longer fits. The manual scan log
 * (`manual_scans` and its items, steps, calls and failures) is kept too: it is the record of
 * runs that happened, and a later run skips the gone competitor as not in setup.
 *
 * No scan can start in between the busy check and the delete: the workspace row is locked, which
 * a manual run's creation also takes (`createRun`), and the competitor's nightly jobs are locked
 * before they are read, so a job cannot be claimed meanwhile (`claimDue` skips locked rows) and
 * one claimed just before is seen as running.
 */
export async function removeCompetitor(
  client: ClientBase,
  competitorId: string,
): Promise<RemoveCompetitorResult> {
  return inTransaction(client, async (): Promise<RemoveCompetitorResult> => {
    // The workspace row is locked, as adding a competitor and creating a manual run do, so none of
    // them interleaves with a remove.
    await client.query(`SELECT 1 FROM workspace WHERE id = 'default' FOR UPDATE`);
    const { rows: target } = await client.query(
      'SELECT 1 FROM scan_targets WHERE competitor_id = $1 FOR UPDATE',
      [competitorId],
    );
    if (target.length === 0) return { ok: false, reason: 'not_found' };
    // Locked before the check: a job being claimed now is waited for and then seen as running.
    const { rows: jobs } = await client.query<{ status: string }>(
      'SELECT status FROM scan_jobs WHERE competitor_id = $1 FOR UPDATE',
      [competitorId],
    );
    const { rows: manual } = await client.query(
      `SELECT 1 FROM manual_scans WHERE status IN ('learning', 'queued', 'running') LIMIT 1`,
    );
    if (manual.length > 0 || jobs.some((j) => j.status === 'running')) {
      return { ok: false, reason: 'scan_running' };
    }
    for (const table of [
      'promotion_changes',
      'competitor_promotions',
      'competitor_pages',
      'scan_runs',
      'scan_jobs',
      'competitor_learning',
      'scan_targets',
    ]) {
      await client.query(`DELETE FROM ${table} WHERE competitor_id = $1`, [competitorId]);
    }
    return { ok: true };
  });
}
