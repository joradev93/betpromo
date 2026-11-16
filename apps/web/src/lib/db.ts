/** One Postgres pool for the web app's server code. DATABASE_URL, as in db/config.ts. */
import pg from 'pg';

const DEFAULT_DATABASE_URL = 'postgres://betpromo:betpromo@localhost:5433/betpromo';

let pool: pg.Pool | undefined;

export function dbPool(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: process.env['DATABASE_URL'] ?? DEFAULT_DATABASE_URL });
  return pool;
}
