/**
 * Creates the operator's project from the onboarding draft (spec §6.3): the workspace, its own
 * sources, one scan target and one learning row per competitor, all in one transaction. Staged
 * files are moved into the uploads dir first and moved back when anything after that fails.
 * Nothing is queued: no `scan_jobs` row is written (owner decision O3).
 */
import { activeVerticals } from '@betpromo/domain';
import { inTransaction } from '@betpromo/identity';
import type { ClientBase } from 'pg';
// Relative path on purpose: the worker's package entry pulls in Playwright and the parser.
import type { saveTarget } from '../../../worker/src/targets.ts';
import { MissingStagedFile, cleanStaging } from '../uploads/store.ts';
import type { promoteFiles } from '../uploads/store.ts';
import type { CreateInput } from './input.ts';

export const PROJECT_EXISTS = 'A project already exists.';

export interface CreateDeps {
  /** The uploads dir: staged files live in `<uploadsDir>/staging`, kept files in `<uploadsDir>`. */
  uploadsDir: string;
  saveTarget: typeof saveTarget;
  promoteFiles: typeof promoteFiles;
  newId(): string;
  now(): Date;
}

export type CreateResult = { ok: true } | { ok: false; message: string };

/** Thrown inside the transaction when another create committed the workspace first. */
class ProjectExists extends Error {}

export async function createProject(
  client: ClientBase,
  input: CreateInput,
  deps: CreateDeps,
): Promise<CreateResult> {
  const existing = await client.query("SELECT 1 FROM workspace WHERE id = 'default'");
  if (existing.rows.length > 0) return { ok: false, message: PROJECT_EXISTS };

  const now = deps.now();
  await cleanStaging(deps.uploadsDir, now);

  let promoted: Awaited<ReturnType<typeof promoteFiles>>;
  try {
    promoted = await deps.promoteFiles(
      deps.uploadsDir,
      input.files.map((f) => f.id),
    );
  } catch (error) {
    if (error instanceof MissingStagedFile) {
      const name = input.files.find((f) => f.id === error.id)?.name ?? error.id;
      return {
        ok: false,
        message: `The file "${name}" is no longer on the server. Remove it and upload it again.`,
      };
    }
    throw error;
  }

  try {
    await inTransaction(client, () => writeProject(client, input, deps, now));
  } catch (error) {
    // The error that broke the create is the one to report; a failed move back leaves the files
    // in the uploads dir, where no source row points at them.
    await promoted.undo().catch(() => undefined);
    if (error instanceof ProjectExists) return { ok: false, message: PROJECT_EXISTS };
    throw error;
  }
  return { ok: true };
}

async function writeProject(
  client: ClientBase,
  input: CreateInput,
  deps: CreateDeps,
  now: Date,
): Promise<void> {
  // The draft keeps the URL when the operator switches back to "no website": the choice decides.
  const website = input.hasWebsite === true ? (input.promotionsUrl ?? null) : null;
  const inserted = await client.query(
    `INSERT INTO workspace (id, name, region, website, products, jurisdictions, competitor_limit,
       created_at)
     VALUES ('default', $1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO NOTHING`,
    [
      input.company,
      input.region,
      website,
      JSON.stringify(input.products),
      JSON.stringify(input.licences),
      input.competitorLimit,
      now,
    ],
  );
  if (inserted.rowCount === 0) throw new ProjectExists();

  if (website !== null) {
    await client.query(
      `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at)
       VALUES ($1, 'website', $2, $2, NULL, $3)`,
      [deps.newId(), website, now],
    );
  }
  for (const file of input.files) {
    await client.query(
      `INSERT INTO own_sources (id, kind, ref, name, size_bytes, added_at)
       VALUES ($1, 'document', $2, $3, $4, $5)`,
      [deps.newId(), file.id, file.name, file.size, now],
    );
  }

  const verticals = [...activeVerticals(input.products)];
  for (const competitor of input.competitors) {
    const competitorId = `c-${deps.newId()}`;
    await deps.saveTarget(client, {
      competitor_id: competitorId,
      domain: competitor.domain,
      active_verticals: verticals,
      egress: { kind: 'direct' },
    });
    await client.query('INSERT INTO competitor_learning (competitor_id, url) VALUES ($1, $2)', [
      competitorId,
      competitor.url,
    ]);
  }
}
