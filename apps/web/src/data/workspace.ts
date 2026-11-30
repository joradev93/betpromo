/**
 * The operator's workspace: one row until S10d adds accounts. Its products decide the verticals
 * every screen reads (CLAUDE.md rule 8). Relative imports only in this folder: scripts load it.
 */
import type { Product, Vertical } from '@betpromo/domain';
import { activeVerticals } from '@betpromo/domain';
import type { ClientBase } from 'pg';

export interface Workspace {
  readonly name: string;
  readonly website?: string;
  /** Set by onboarding (S10d); absent on rows from before it. */
  readonly region?: string;
  readonly products: readonly Product[];
  /** `activeVerticals(products)` without `multi`. */
  readonly verticals: readonly Vertical[];
  readonly jurisdictions: readonly string[];
  readonly competitorLimit: number;
}

export async function loadWorkspace(client: ClientBase): Promise<Workspace | undefined> {
  const { rows } = await client.query<{
    name: string;
    website: string | null;
    region: string | null;
    products: Product[];
    jurisdictions: string[];
    competitor_limit: number;
  }>(
    `SELECT name, website, region, products, jurisdictions, competitor_limit
       FROM workspace WHERE id = 'default'`,
  );
  const row = rows[0];
  if (row === undefined) return undefined;
  const verticals =
    row.products.length === 0
      ? []
      : [...activeVerticals(row.products)].filter((v) => v !== 'multi');
  return {
    name: row.name,
    ...(row.website === null ? {} : { website: row.website }),
    ...(row.region === null ? {} : { region: row.region }),
    products: row.products,
    verticals,
    jurisdictions: row.jurisdictions,
    competitorLimit: row.competitor_limit,
  };
}
