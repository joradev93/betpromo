/**
 * Resource health (S08): how each resource of a site manifest did on its last scans.
 *
 * - `working`: read at its own tier.
 * - `needs_browser`: plain HTTP stopped working and only the browser tier reads it. The tier
 *   verdict is revocable: the override is kept for this manifest and forgotten when a newer
 *   reconnaissance replaces the manifest.
 * - `stale`: it could not be read at any tier. The operator is asked to run reconnaissance again.
 */
import type { Tier } from '@betpromo/manifest';
import type { ClientBase } from 'pg';

export type HealthState = 'working' | 'stale' | 'needs_browser';

export interface ResourceHealth {
  readonly domain: string;
  /** `list:<list id>` or `item:<list id>` (resourceId). */
  readonly resource_id: string;
  readonly state: HealthState;
  readonly tier_override?: Tier;
  /** The manifest this health was measured against. */
  readonly manifest_learned_at: string;
  readonly consecutive_failures: number;
  readonly last_ok_at?: string;
  readonly last_error?: string;
}

export type Outcome =
  | { readonly ok: true; readonly tier: Tier; readonly demoted: boolean }
  | { readonly ok: false; readonly error: string };

export function resourceId(listId: string, level: 'list' | 'item'): string {
  return `${level}:${listId}`;
}

const sameOrNewer = (measuredAt: string, learnedAt: string): boolean =>
  Date.parse(measuredAt) >= Date.parse(learnedAt);

export function nextHealth(
  prev: ResourceHealth | undefined,
  outcome: Outcome,
  ctx: {
    readonly domain: string;
    readonly resource_id: string;
    readonly manifest_learned_at: string;
    readonly now: string;
  },
): ResourceHealth {
  // A newer reconnaissance starts the resource's history again.
  const base =
    prev !== undefined && sameOrNewer(prev.manifest_learned_at, ctx.manifest_learned_at)
      ? prev
      : undefined;
  const head = {
    domain: ctx.domain,
    resource_id: ctx.resource_id,
    manifest_learned_at: ctx.manifest_learned_at,
  };
  if (!outcome.ok) {
    return {
      ...head,
      state: 'stale',
      ...(base?.tier_override === undefined ? {} : { tier_override: base.tier_override }),
      consecutive_failures: (base?.consecutive_failures ?? 0) + 1,
      ...(base?.last_ok_at === undefined ? {} : { last_ok_at: base.last_ok_at }),
      last_error: outcome.error,
    };
  }
  const override: Tier | undefined = outcome.demoted ? outcome.tier : base?.tier_override;
  return {
    ...head,
    state: override === 'browser' ? 'needs_browser' : 'working',
    ...(override === undefined ? {} : { tier_override: override }),
    consecutive_failures: 0,
    last_ok_at: ctx.now,
  };
}

/** The tier to read a resource at: a demotion recorded against this manifest, else its own. */
export function effectiveTier(
  manifestTier: Tier,
  health: ResourceHealth | undefined,
  learnedAt: string,
): Tier {
  return health?.tier_override !== undefined && sameOrNewer(health.manifest_learned_at, learnedAt)
    ? health.tier_override
    : manifestTier;
}

/** The re-reconnaissance prompt: a resource no tier can read. */
export function needsReconnaissance(h: ResourceHealth): boolean {
  return h.state === 'stale';
}

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'`;

interface HealthRow {
  domain: string;
  resource_id: string;
  state: HealthState;
  tier_override: Tier | null;
  manifest_learned_at: string;
  consecutive_failures: number;
  last_ok_at: string | null;
  last_error: string | null;
}

export async function loadHealth(client: ClientBase, domain: string): Promise<ResourceHealth[]> {
  const { rows } = await client.query<HealthRow>(
    `SELECT domain, resource_id, state, tier_override,
            to_char(manifest_learned_at AT TIME ZONE 'UTC', ${ISO}) AS manifest_learned_at,
            consecutive_failures,
            to_char(last_ok_at AT TIME ZONE 'UTC', ${ISO}) AS last_ok_at,
            last_error
     FROM resource_health WHERE domain = $1 ORDER BY resource_id`,
    [domain],
  );
  return rows.map((r) => ({
    domain: r.domain,
    resource_id: r.resource_id,
    state: r.state,
    ...(r.tier_override === null ? {} : { tier_override: r.tier_override }),
    manifest_learned_at: r.manifest_learned_at,
    consecutive_failures: r.consecutive_failures,
    ...(r.last_ok_at === null ? {} : { last_ok_at: r.last_ok_at }),
    ...(r.last_error === null ? {} : { last_error: r.last_error }),
  }));
}

export async function saveHealth(
  client: ClientBase,
  health: readonly ResourceHealth[],
): Promise<void> {
  for (const h of health) {
    await client.query(
      `INSERT INTO resource_health (domain, resource_id, state, tier_override, manifest_learned_at,
                                    consecutive_failures, last_ok_at, last_error)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (domain, resource_id) DO UPDATE
         SET state = EXCLUDED.state, tier_override = EXCLUDED.tier_override,
             manifest_learned_at = EXCLUDED.manifest_learned_at,
             consecutive_failures = EXCLUDED.consecutive_failures,
             last_ok_at = EXCLUDED.last_ok_at, last_error = EXCLUDED.last_error`,
      [
        h.domain,
        h.resource_id,
        h.state,
        h.tier_override ?? null,
        h.manifest_learned_at,
        h.consecutive_failures,
        h.last_ok_at ?? null,
        h.last_error ?? null,
      ],
    );
  }
}

export async function deleteHealth(
  client: ClientBase,
  domain: string,
  resourceIds: readonly string[],
): Promise<void> {
  if (resourceIds.length === 0) return;
  await client.query(
    'DELETE FROM resource_health WHERE domain = $1 AND resource_id = ANY($2::text[])',
    [domain, [...resourceIds]],
  );
}
