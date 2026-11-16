/** POST /api/extension/manifest — the extension reports what it learned about a site (S07, D8). */
import { loadManifest, saveManifest } from '@betpromo/manifest';
import { dbPool } from '@/lib/db.ts';
import { checkRequest, intakeManifest } from '@/lib/manifest-intake.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const refused = checkRequest({
    contentType: request.headers.get('content-type') ?? undefined,
    origin: request.headers.get('origin') ?? undefined,
    contentLength: request.headers.get('content-length') ?? undefined,
  });
  if (refused !== undefined)
    return Response.json({ error: refused.error }, { status: refused.status });
  const result = await intakeManifest(await request.text(), {
    allowLocal: process.env['BETPROMO_ALLOW_LOCAL_SITES'] === '1',
    load: async (domain) => {
      const client = await dbPool().connect();
      try {
        return await loadManifest(client, domain);
      } finally {
        client.release();
      }
    },
    save: async (m) => {
      const client = await dbPool().connect();
      try {
        await saveManifest(client, m, new Date().toISOString());
      } finally {
        client.release();
      }
    },
    now: () => new Date().toISOString(),
  });
  return Response.json(result.error === undefined ? { ok: true } : { error: result.error }, {
    status: result.status,
  });
}
