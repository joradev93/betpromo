/**
 * Settings writes (S10c, design brief screen 18), server-only: adding a competitor after
 * onboarding, changing the product mix, and the re-scan notice a product change raises (spec
 * stage 02, decision 24). Relative imports only in this folder: scripts load it.
 */
import type { Product } from '@betpromo/domain';
import { MVP_PRODUCTS, activeVerticals } from '@betpromo/domain';
import { inTransaction } from '@betpromo/identity';
import type { ClientBase } from 'pg';
// Relative path on purpose: the worker's package entry pulls in Playwright and the parser.
import type { saveTarget } from '../../../worker/src/targets.ts';
import { normaliseCompetitor } from '../onboarding/domain.ts';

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
