/**
 * Minimal forward-only migration runner.
 *
 * - Files in the migrations directory are named NNNN_snake_case.sql and applied in order.
 * - Each file runs in its own transaction and is recorded in schema_migrations with a checksum.
 * - Re-running is a no-op (idempotent). Editing an already-applied file is an error,
 *   never a silent re-apply: write a new migration instead.
 * - An advisory lock stops two runners from applying the same file at once.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ClientBase } from 'pg';

export interface Migration {
  readonly name: string;
  readonly sql: string;
  readonly checksum: string;
}

export interface MigrateResult {
  readonly applied: readonly string[];
  readonly alreadyApplied: readonly string[];
}

const MIGRATION_FILE = /^\d{4}_[a-z0-9_]+\.sql$/;

/** Arbitrary constant key for pg_advisory_lock, unique to this runner. */
const LOCK_KEY = 0x6265_7470; // "betp"

export function checksum(sql: string): string {
  return createHash('sha256').update(sql).digest('hex');
}

export function loadMigrations(dir: string): Migration[] {
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql'));

  const badlyNamed = files.filter((f) => !MIGRATION_FILE.test(f));
  if (badlyNamed.length > 0) {
    throw new Error(
      `Migration files must be named NNNN_snake_case.sql. Offending: ${badlyNamed.join(', ')}`,
    );
  }

  const sorted = [...files].sort();
  const prefixes = sorted.map((f) => f.slice(0, 4));
  const duplicate = prefixes.find((p, i) => prefixes.indexOf(p) !== i);
  if (duplicate !== undefined) {
    throw new Error(`Two migrations share the number ${duplicate}.`);
  }

  return sorted.map((name) => {
    const sql = readFileSync(join(dir, name), 'utf8');
    return { name, sql, checksum: checksum(sql) };
  });
}

export async function migrate(client: ClientBase, dir: string): Promise<MigrateResult> {
  const migrations = loadMigrations(dir);

  await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name        text PRIMARY KEY,
        checksum    text NOT NULL,
        applied_at  timestamptz NOT NULL DEFAULT now()
      )
    `);

    const { rows } = await client.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations',
    );
    const recorded = new Map(rows.map((r) => [r.name, r.checksum]));

    const applied: string[] = [];
    const alreadyApplied: string[] = [];

    for (const m of migrations) {
      const previous = recorded.get(m.name);
      if (previous !== undefined) {
        if (previous !== m.checksum) {
          throw new Error(
            `Migration ${m.name} was changed after it was applied. Write a new migration instead.`,
          );
        }
        alreadyApplied.push(m.name);
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(m.sql);
        await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [
          m.name,
          m.checksum,
        ]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${m.name} failed`, { cause: error });
      }
      applied.push(m.name);
    }

    return { applied, alreadyApplied };
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]);
  }
}
