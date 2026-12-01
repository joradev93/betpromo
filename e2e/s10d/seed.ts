/**
 * Seeds for the S10d capture and sources screens, written to the onboarding e2e database
 * (`betpromo_e2e_onboarding`) that the server on port 3101 reads. Test data only.
 *
 * The rows are made the way the product makes them: the project by onboarding's own
 * `createProject` (workspace, own sources, scan targets, learning rows; documents staged and
 * promoted in the server's uploads dir), learned sites by S07's `saveManifest` with a recorded
 * manifest (fixtures/recon), a stored learning failure by the capture screen's
 * `storeLearningFailure`, and a server scan by the identity engine (`applyScan`, `writeState`)
 * and the worker's own `recordScan`. Promotions are corpus ground truth (as in e2e/s10b/seed.ts).
 * Accounts and sessions are left alone: the spec's signed-up owner stays signed in.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ParsedPromotion, Product, Vertical } from '@betpromo/domain';
import { activeVerticals } from '@betpromo/domain';
import type { Scan } from '@betpromo/identity';
import { applyScan, emptyState, writeState } from '@betpromo/identity';
import { parseManifest, saveManifest } from '@betpromo/manifest';
import type pg from 'pg';
import { failureText } from '../../apps/web/src/app/(app)/scan/copy.ts';
import { storeLearningFailure } from '../../apps/web/src/data/capture.ts';
import { createProject } from '../../apps/web/src/onboarding/create.ts';
import { promoteFiles, stageFile } from '../../apps/web/src/uploads/store.ts';
import { recordScan } from '../../apps/worker/src/record-scan.ts';
import { saveTarget } from '../../apps/worker/src/targets.ts';
import { fixture } from '../s10b/seed.ts';
import { ONBOARDING_UPLOADS, withOnboardingDatabase } from './db.ts';

/** The tables a seed replaces. `users` and `sessions` are kept. */
const PROJECT_TABLES = [
  'workspace',
  'own_sources',
  'competitor_learning',
  'scan_targets',
  'site_manifests',
  'scan_jobs',
  'scan_runs',
  'promotion_changes',
  'competitor_promotions',
  'competitor_pages',
] as const;

const RECON = fileURLToPath(new URL('../../fixtures/recon/', import.meta.url));
const PRODUCTS: readonly Product[] = ['casino', 'live_casino'];

/** Domains with a recorded site manifest in fixtures/recon: the only ones a seed can mark learned. */
export const LEARNABLE = ['vbet.am', 'totogaming.am', 'daznbet.fr', 'adjarabet.am'] as const;
export type Learnable = (typeof LEARNABLE)[number];

/** What one server scan of a competitor read: corpus promotions, casino and live casino only. */
const SCANNED: readonly ParsedPromotion[] = [
  fixture('olybet.eu-2026-11-27-12', 'DROPS & WINS'),
  fixture('olybet.eu-2026-11-27-6', 'LUCKY RUSH LEADERBOARDS'),
  fixture('olybet.eu-2026-11-27-8', 'Live Casino Cashback'),
];

/** What the screens must show for the scanned competitor, worked out from the promotions. */
export const SCANNED_COUNTS = {
  promotions: SCANNED.length,
  casino: SCANNED.filter((p) =>
    p.components.some((c) => c.vertical === 'casino' || c.vertical === 'multi'),
  ).length,
  live_casino: SCANNED.filter((p) =>
    p.components.some((c) => c.vertical === 'live_casino' || c.vertical === 'multi'),
  ).length,
} as const;

export interface SeedCompetitor {
  /** The promotions page as the operator typed it; the domain is taken from it. */
  readonly url: string;
  /** A `site_manifests` row exists (the domain must be one of LEARNABLE). */
  readonly learned?: true;
  /** One complete server scan exists (SCANNED). */
  readonly scanned?: true;
  /** The extension's reason code of a failed learning run, stored in plain words. */
  readonly failure?: string;
}

export interface SeedProject {
  readonly website?: string;
  /** Text documents, staged and promoted as an upload is. */
  readonly documents?: readonly string[];
  readonly competitors?: readonly SeedCompetitor[];
}

const domainOf = (url: string): string => new URL(url).hostname.replace(/^www\./, '');

function manifestFor(domain: string): ReturnType<typeof parseManifest> {
  if (!(LEARNABLE as readonly string[]).includes(domain)) {
    throw new Error(`${domain} has no recorded manifest in fixtures/recon`);
  }
  return parseManifest(JSON.parse(readFileSync(`${RECON}${domain}.manifest.json`, 'utf8')));
}

/** A site learned by the extension: S07's own writer, a recorded manifest. */
export async function seedManifest(domain: Learnable): Promise<void> {
  await withOnboardingDatabase(async (client) => {
    await saveManifest(client, manifestFor(domain), new Date().toISOString());
  });
}

async function competitorId(client: pg.ClientBase, domain: string): Promise<string> {
  const { rows } = await client.query<{ competitor_id: string }>(
    'SELECT competitor_id FROM scan_targets WHERE domain = $1',
    [domain],
  );
  const id = rows[0]?.competitor_id;
  if (id === undefined) throw new Error(`no scan target for ${domain}`);
  return id;
}

/** One complete scan of SCANNED, stored as the worker stores it. */
async function storeScan(client: pg.ClientBase, id: string, domain: string): Promise<void> {
  const at = new Date(Date.now() - 2 * 3_600_000).toISOString();
  const scan: Scan = {
    competitor_id: id,
    scanned_at: at,
    complete: true,
    pages: SCANNED.map((promotion, i) => ({
      url: `https://${domain}/promotions/${String(i + 1)}`,
      kind: 'item',
      text_hash: `${domain}#${promotion.name}`,
      observations: [{ kind: 'parsed', promotion }],
    })),
  };
  const before = emptyState(id);
  let next = 0;
  const result = applyScan(before, scan, () => `${id}-p${String(++next)}`);
  await writeState(client, result.state);
  await recordScan(client, {
    competitorId: id,
    night: at.slice(0, 10),
    startedAt: at,
    finishedAt: at,
    report: { complete: true, reasons: [] },
    verticals: [...activeVerticals(PRODUCTS)] as Vertical[],
    before,
    scan,
    result,
  });
}

/**
 * Replaces the project with this one: casino and live casino, UKGC, the given website, documents
 * and competitors, then each competitor's learned / scanned / failed state.
 */
export async function seedProject(project: SeedProject): Promise<void> {
  await withOnboardingDatabase(async (client) => {
    await client.query(`TRUNCATE ${PROJECT_TABLES.join(', ')} RESTART IDENTITY`);
    await writeProject(client, ONBOARDING_UPLOADS, project);
  });
}

/**
 * Writes the project into a database whose project tables are empty, with documents promoted into
 * `uploadsDir` (the web server's `BETPROMO_UPLOADS_DIR`). The S10f suite (e2e/s10f/seed.ts) writes
 * its projects the same way into its own database.
 */
export async function writeProject(
  client: pg.ClientBase,
  uploadsDir: string,
  project: SeedProject,
): Promise<void> {
  const now = new Date();
  const files = [];
  for (const [i, text] of (project.documents ?? []).entries()) {
    files.push(
      await stageFile(
        uploadsDir,
        `promotions-${String(i + 1)}.txt`,
        new TextEncoder().encode(text),
        now,
      ),
    );
  }
  const competitors = project.competitors ?? [];
  const result = await createProject(
    client,
    {
      company: 'Seed Casino',
      region: 'United Kingdom',
      licences: ['UKGC'],
      products: ['casino', 'live_casino'],
      hasWebsite: project.website !== undefined,
      ...(project.website === undefined ? {} : { promotionsUrl: project.website }),
      files,
      competitors: competitors.map((c) => ({ url: c.url, domain: domainOf(c.url) })),
      competitorLimit: Math.max(3, competitors.length),
    },
    {
      uploadsDir,
      saveTarget,
      promoteFiles,
      newId: randomUUID,
      now: () => now,
    },
  );
  if (!result.ok) throw new Error(`seed project not created: ${result.message}`);
  for (const c of competitors) {
    const domain = domainOf(c.url);
    if (c.learned === true) await saveManifest(client, manifestFor(domain), now.toISOString());
    const id = await competitorId(client, domain);
    if (c.scanned === true) await storeScan(client, id, domain);
    if (c.failure !== undefined) {
      await storeLearningFailure(client, id, failureText(c.failure), now);
    }
  }
}
