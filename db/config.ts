import { fileURLToPath } from 'node:url';

/** Matches compose.yaml and .env.example. Overridden by DATABASE_URL. */
export const DEFAULT_DATABASE_URL = 'postgres://betpromo:betpromo@localhost:5433/betpromo';

export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations', import.meta.url));

export function databaseUrl(): string {
  return process.env['DATABASE_URL'] ?? DEFAULT_DATABASE_URL;
}
