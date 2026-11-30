// Upload staging for onboarding (S10d). A file is staged under `<uploads>/staging/<uuid>` when the
// operator picks it, and moved to `<uploads>/<uuid>` when the workspace is created.
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, parse } from 'node:path';
import { detectFormat } from '@betpromo/documents';

import { MAX_UPLOAD_BYTES, TOO_LARGE_MESSAGE } from './limits.ts';

export { MAX_UPLOAD_BYTES };
export const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'txt', 'csv', 'xlsx'] as const;

const STAGING_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A user-facing refusal: the message is safe to show on screen. */
export class UploadRefused extends Error {}

/** A staged file named at create time is no longer on disk. */
export class MissingStagedFile extends Error {
  constructor(readonly id: string) {
    super(`Staged file ${id} is missing`);
  }
}

/** Walk up from the working directory to the folder that holds `pnpm-workspace.yaml`. */
function repoRoot(): string {
  let current = process.cwd();
  for (;;) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current;
    const parent = dirname(current);
    if (parent === current || parse(current).root === current) return process.cwd();
    current = parent;
  }
}

export function uploadsDir(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const set = env['BETPROMO_UPLOADS_DIR'];
  return set !== undefined && set !== '' ? set : join(repoRoot(), 'data', 'uploads');
}

export function stagedPath(dir: string, id: string): string {
  if (!UUID.test(id)) throw new UploadRefused('That file id is not valid.');
  return join(dir, 'staging', id);
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** Delete staged files whose last change is older than 3 days. */
export async function cleanStaging(dir: string, now: Date): Promise<void> {
  const staging = join(dir, 'staging');
  let names: string[];
  try {
    names = await readdir(staging);
  } catch {
    return;
  }
  for (const name of names) {
    try {
      const { mtimeMs } = await stat(join(staging, name));
      if (now.getTime() - mtimeMs > STAGING_MAX_AGE_MS)
        await rm(join(staging, name), { force: true });
    } catch {
      // Gone already, or not ours to read: leave it.
    }
  }
}

export async function stageFile(
  dir: string,
  name: string,
  bytes: Uint8Array,
  now: Date,
): Promise<{ id: string; name: string; size: number }> {
  const ext = extensionOf(name);
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new UploadRefused('This file type is not supported. Use PDF, DOCX, TXT, CSV or XLSX.');
  }
  if (bytes.length > MAX_UPLOAD_BYTES) {
    throw new UploadRefused(TOO_LARGE_MESSAGE);
  }
  const detected = detectFormat({ bytes, filename: name });
  if (!detected.ok) throw new UploadRefused(`This file cannot be read: ${detected.reason}.`);
  // A .txt file may read as CSV (both are plain text); every other extension must match exactly.
  const sameKind = detected.format === ext || (ext === 'txt' && detected.format === 'csv');
  if (!sameKind) {
    throw new UploadRefused(
      `The content of this file does not match its .${ext} name. It looks like ${detected.format.toUpperCase()}.`,
    );
  }
  await cleanStaging(dir, now);
  const id = randomUUID();
  await mkdir(join(dir, 'staging'), { recursive: true });
  await writeFile(stagedPath(dir, id), bytes);
  return { id, name, size: bytes.length };
}

export async function unstageFile(dir: string, id: string): Promise<void> {
  await rm(stagedPath(dir, id), { force: true });
}

/** Move staged files to `<dir>/<id>`. On a missing file, earlier moves are undone before it throws. */
export async function promoteFiles(
  dir: string,
  ids: string[],
): Promise<{ moved: string[]; undo(): Promise<void> }> {
  const moved: string[] = [];
  const undo = async (): Promise<void> => {
    for (const id of [...moved].reverse()) {
      await rename(join(dir, id), stagedPath(dir, id));
    }
  };
  for (const id of ids) {
    const from = stagedPath(dir, id);
    try {
      await rename(from, join(dir, id));
    } catch (error) {
      await undo();
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new MissingStagedFile(id);
      throw error;
    }
    moved.push(id);
  }
  return { moved, undo };
}
