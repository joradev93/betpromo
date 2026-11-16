/** GET /api/extension/download — the zip built by `pnpm extension:build` (S07, D10). */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** apps/web is the working directory of `next start` and `next dev`. */
const ZIP = join(process.cwd(), '..', 'extension', 'dist', 'betpromo-extension.zip');

export async function GET(): Promise<Response> {
  try {
    const zip = await readFile(ZIP);
    return new Response(new Uint8Array(zip), {
      headers: {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="betpromo-extension.zip"',
      },
    });
  } catch {
    return Response.json(
      { error: 'The extension has not been built. Run pnpm extension:build.' },
      { status: 404 },
    );
  }
}
