/**
 * The operator's uploaded documents in a manual run (S10f spec §6.3 step 2). A document is read
 * once: after a successful read its promotions are stored as `own_promotions` rows (source
 * 'document', `source_ref` = the `own_sources` id, id `doc-<uuid>` assigned once) and the source's
 * `read_at` and `read_sha256` are set, in one transaction. A later run finds the same bytes and
 * reads nothing. A failed or halted read stores nothing for that file.
 *
 * Worker only: it calls the model through `readDocument`, so the web app must not import it.
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readDocument } from '@betpromo/documents';
import type { Vertical } from '@betpromo/domain';
import { inTransaction } from '@betpromo/identity';
import type { ModelClient } from '@betpromo/parser';
import type { ClientBase } from 'pg';
// The same BETPROMO_UPLOADS_DIR resolution as the web app that stores the uploads.
import { uploadsDir } from '../../../web/src/uploads/store.ts';
import type { HaltReason } from './budget.ts';
import { ScanHalted } from './budget.ts';

export type DocumentOutcome =
  | { kind: 'read'; promotions: number }
  | { kind: 'already_read'; readAt: string }
  | { kind: 'failed'; reason: string }
  | { kind: 'halted'; reason: HaltReason };

export interface OwnDocumentSource {
  readonly id: string;
  /** The stored file name under the uploads directory. */
  readonly ref: string;
  /** The original file name, as the operator uploaded it. */
  readonly name: string;
  /** ISO timestamp of the upload; its UTC date is the capture date. */
  readonly addedAt: string;
}

export interface OwnDocumentDeps {
  readonly client: ModelClient;
  readonly verticals: ReadonlySet<Vertical>;
  /** Where the uploads are stored; the web app's BETPROMO_UPLOADS_DIR resolution when absent. */
  readonly uploadsDir?: string;
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export async function readOwnDocument(
  client: ClientBase,
  source: OwnDocumentSource,
  deps: OwnDocumentDeps,
  now: Date,
): Promise<DocumentOutcome> {
  let bytes: Uint8Array;
  try {
    bytes = await readFile(join(deps.uploadsDir ?? uploadsDir(), source.ref));
  } catch (error) {
    // A plain reason: the error message would show a server path.
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
    return {
      kind: 'failed',
      reason: missing ? 'the uploaded file is missing' : 'the uploaded file cannot be read',
    };
  }
  const sha256 = createHash('sha256').update(bytes).digest('hex');

  const { rows } = await client.query<{ read_at: Date | null; read_sha256: string | null }>(
    'SELECT read_at, read_sha256 FROM own_sources WHERE id = $1',
    [source.id],
  );
  const known = rows[0];
  if (known?.read_at != null && known.read_sha256 === sha256) {
    return { kind: 'already_read', readAt: known.read_at.toISOString() };
  }

  let result;
  try {
    result = await readDocument(
      { bytes, filename: source.name },
      {
        verticals: deps.verticals,
        capturedAt: new Date(source.addedAt).toISOString().slice(0, 10),
        client: deps.client,
      },
    );
  } catch (error) {
    if (error instanceof ScanHalted) return { kind: 'halted', reason: error.reason };
    return { kind: 'failed', reason: message(error) };
  }
  if (result.status === 'failed') return { kind: 'failed', reason: result.reason };

  const { promotions } = result;
  await inTransaction(client, async () => {
    for (const { promotion } of promotions) {
      await client.query(
        `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
         VALUES ($1, 'document', $2, $3, $4, $4)`,
        [`doc-${randomUUID()}`, source.id, JSON.stringify(promotion), now],
      );
    }
    await client.query('UPDATE own_sources SET read_at = $2, read_sha256 = $3 WHERE id = $1', [
      source.id,
      now,
      sha256,
    ]);
  });
  return { kind: 'read', promotions: promotions.length };
}
