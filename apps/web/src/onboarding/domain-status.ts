/** Which competitor domains are already learned (spec §5.2, step 3: "ready to scan" / "new site"). */
import type { ClientBase } from 'pg';

/** The domains among `domains` that have a `site_manifests` row. Read only. */
export async function knownDomains(client: ClientBase, domains: string[]): Promise<Set<string>> {
  if (domains.length === 0) return new Set();
  const { rows } = await client.query<{ domain: string }>(
    'SELECT domain FROM site_manifests WHERE domain = ANY($1::text[])',
    [domains],
  );
  return new Set(rows.map((r) => r.domain));
}
