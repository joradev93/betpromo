/**
 * The capture screen's data (S10d spec §5.3), server-only: competitors with what the database
 * knows of them (`site_manifests`, `scan_runs`, `competitor_learning`, identity records) and the
 * own sources, plus the writes of a learning failure. The pure step logic the browser runs lives
 * in `app/(app)/scan/steps.ts`. Relative imports only in this folder: scripts load it.
 */
import type { Product, Vertical } from '@betpromo/domain';
import { covers } from '@betpromo/manifest';
import type { ClientBase } from 'pg';
import { countTracked, promotionScope } from './competitors.ts';
import { loadWorkspace } from './workspace.ts';

export interface CaptureCompetitor {
  readonly id: string;
  readonly domain: string;
  /**
   * The promotions page stored at create (`competitor_learning.url`). Absent for competitors made
   * before S10d: they are never learned from the bare domain.
   */
  readonly url?: string;
  /** The domain's stored manifest covers the operator's verticals (`learnedDomains`). */
  readonly learned: boolean;
  /** The plain-language reason of the last failed learning run; absent when none or after success. */
  readonly lastFailure?: string;
  /** Active promotion records in the operator's verticals; absent before any `scan_runs` row. */
  readonly scan?: { readonly promotions: number };
}

export interface CaptureSource {
  readonly id: string;
  readonly kind: 'website' | 'document';
  readonly name: string;
}

export interface Capture {
  readonly competitors: readonly CaptureCompetitor[];
  readonly sources: readonly CaptureSource[];
  readonly hasWebsite: boolean;
  readonly products: readonly Product[];
}

interface CompetitorRow {
  competitor_id: string;
  domain: string;
  url: string | null;
  last_failure: string | null;
  scanned: boolean;
}

/**
 * The domains among `domains` whose stored manifest covers `verticals`: a `site_manifests` row
 * exists and no tab of these verticals was skipped as inactive (`covers`, the rule the worker's
 * scan applies). A site learned before the operator added a vertical is learned again (spec
 * stage 02, decision 24). Read only.
 */
export async function learnedDomains(
  client: ClientBase,
  domains: readonly string[],
  verticals: readonly Vertical[],
): Promise<Set<string>> {
  if (domains.length === 0) return new Set();
  const { rows } = await client.query<{ domain: string; skipped: unknown }>(
    `SELECT domain, manifest -> 'skipped' AS skipped FROM site_manifests
      WHERE domain = ANY($1::text[])`,
    [[...domains]],
  );
  const active = new Set(verticals);
  const learned = new Set<string>();
  for (const row of rows) {
    // A stored row without the list (older or test rows) skipped nothing.
    const skipped = Array.isArray(row.skipped)
      ? (row.skipped as Parameters<typeof covers>[0]['skipped'])
      : [];
    if (covers({ skipped }, active)) learned.add(row.domain);
  }
  return learned;
}

/**
 * Enabled competitors ordered by domain, at most the workspace's competitor limit (as the data
 * screens read them), and the own sources in the order they were added. Without a workspace
 * there is nothing to show. A competitor's promotion count is exact: S10b's `countTracked` (its
 * active records in the operator's verticals, less list-only cards of another product, as the
 * dashboard counts them), shown only once a `scan_runs` row exists.
 */
export async function loadCapture(client: ClientBase): Promise<Capture> {
  const workspace = await loadWorkspace(client);
  if (workspace === undefined)
    return { competitors: [], sources: [], hasWebsite: false, products: [] };
  const { rows } = await client.query<CompetitorRow>(
    `SELECT t.competitor_id, t.domain, l.url, l.last_failure,
            EXISTS (SELECT 1 FROM scan_runs s WHERE s.competitor_id = t.competitor_id) AS scanned
       FROM scan_targets t
       LEFT JOIN competitor_learning l ON l.competitor_id = t.competitor_id
      WHERE t.enabled
      ORDER BY t.domain COLLATE "C", t.competitor_id COLLATE "C"
      LIMIT $1`,
    [workspace.competitorLimit],
  );
  const learned = await learnedDomains(
    client,
    rows.map((r) => r.domain),
    workspace.verticals,
  );
  const competitors: CaptureCompetitor[] = [];
  for (const row of rows) {
    const scan = row.scanned
      ? {
          scan: {
            promotions: await countTracked(
              client,
              [row.competitor_id],
              workspace.verticals,
              (await promotionScope(client, [row.competitor_id], workspace.verticals)).outside,
            ),
          },
        }
      : {};
    competitors.push({
      id: row.competitor_id,
      domain: row.domain,
      ...(row.url === null ? {} : { url: row.url }),
      learned: learned.has(row.domain),
      ...(row.last_failure === null ? {} : { lastFailure: row.last_failure }),
      ...scan,
    });
  }
  const sources = await client.query<CaptureSource>(
    `SELECT id, kind, name FROM own_sources
      ORDER BY added_at, CASE kind WHEN 'website' THEN 0 ELSE 1 END, name COLLATE "C", id`,
  );
  return {
    competitors,
    sources: sources.rows.map(({ id, kind, name }) => ({ id, kind, name })),
    hasWebsite: sources.rows.some((s) => s.kind === 'website'),
    products: workspace.products,
  };
}

/**
 * How many competitors are not learned yet (`learnedDomains` for the operator's verticals): the
 * enabled ones the screens list, ordered by domain, at most `limit` of them (as `loadCapture`
 * reads them). The dashboard links to the capture screen while this is above 0 (owner decision,
 * S10d).
 */
export async function countUnlearnedCompetitors(
  client: ClientBase,
  limit: number,
  verticals: readonly Vertical[],
): Promise<number> {
  const { rows } = await client.query<{ domain: string }>(
    `SELECT t.domain FROM scan_targets t
      WHERE t.enabled
      ORDER BY t.domain COLLATE "C", t.competitor_id COLLATE "C"
      LIMIT $1`,
    [limit],
  );
  const domains = rows.map((r) => r.domain);
  const learned = await learnedDomains(client, domains, verticals);
  return domains.filter((d) => !learned.has(d)).length;
}

/**
 * Writes a failed learning run: the plain-language reason and the attempt time. Only an existing
 * `competitor_learning` row is updated; false when the competitor has none.
 */
export async function storeLearningFailure(
  client: ClientBase,
  competitorId: string,
  reason: string,
  now: Date,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE competitor_learning SET last_failure = $2, last_attempt_at = $3
      WHERE competitor_id = $1`,
    [competitorId, reason, now],
  );
  return rowCount === 1;
}

/** Clears the stored failure after a successful run or a "Try again"; the attempt time stays. */
export async function clearStoredFailure(
  client: ClientBase,
  competitorId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    'UPDATE competitor_learning SET last_failure = NULL WHERE competitor_id = $1',
    [competitorId],
  );
  return rowCount === 1;
}
