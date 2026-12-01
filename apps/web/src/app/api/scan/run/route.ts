/**
 * GET /api/scan/run?after=<stepId> — what the /scan page polls while a manual scan is active
 * (S10f spec §7): the latest run, its steps after the given step id, the worker state, the month's
 * spend and the last ended runs. Session required; never cached.
 */
import { currentUser } from '@/auth/current.ts';
import { runFeed } from '@/data/manual-scan.ts';
import { dbPool } from '@/lib/db.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };

/** `after` is a whole number ≥ 0; absent means from the first step. */
function afterOf(raw: string | null): number | undefined {
  if (raw === null) return 0;
  if (!/^\d{1,15}$/.test(raw)) return undefined;
  return Number(raw);
}

export async function GET(request: Request): Promise<Response> {
  if ((await currentUser()) === undefined) {
    return Response.json(
      { error: 'You are signed out. Sign in again.' },
      { status: 401, headers: NO_STORE },
    );
  }
  const after = afterOf(new URL(request.url).searchParams.get('after'));
  if (after === undefined) {
    return Response.json({ error: 'after must be a step id' }, { status: 400, headers: NO_STORE });
  }
  const client = await dbPool().connect();
  try {
    return Response.json(await runFeed(client, after, new Date()), { headers: NO_STORE });
  } finally {
    client.release();
  }
}
