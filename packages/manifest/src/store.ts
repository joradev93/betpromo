/**
 * Postgres storage of site manifests (db/migrations/0003_site_manifests.sql). A new
 * reconnaissance of a domain replaces its manifest. What is read back is validated again, so a
 * row that no longer fits the format fails loudly instead of being replayed.
 */
import type { ClientBase } from 'pg';
import type { SiteManifest } from './schema.ts';
import { parseManifest } from './schema.ts';

export async function saveManifest(
  client: ClientBase,
  m: SiteManifest,
  now: string,
): Promise<void> {
  const valid = parseManifest(m);
  await client.query(
    `INSERT INTO site_manifests (domain, version, manifest, learned_at, updated_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (domain) DO UPDATE
       SET version = EXCLUDED.version, manifest = EXCLUDED.manifest,
           learned_at = EXCLUDED.learned_at, updated_at = EXCLUDED.updated_at`,
    [valid.domain, valid.version, JSON.stringify(valid), valid.learned_at, now],
  );
}

export async function loadManifest(
  client: ClientBase,
  domain: string,
): Promise<SiteManifest | undefined> {
  const rows = await client.query<{ manifest: unknown }>(
    'SELECT manifest FROM site_manifests WHERE domain = $1',
    [domain],
  );
  const row = rows.rows[0];
  return row === undefined ? undefined : parseManifest(row.manifest);
}
