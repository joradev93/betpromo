/** POST /api/onboarding/files — stage one uploaded document for the workspace being created (S10d). */
import { currentUser } from '@/auth/current.ts';
import { MAX_BODY_BYTES, TOO_LARGE_MESSAGE } from '@/uploads/limits.ts';
import { MAX_UPLOAD_BYTES, UploadRefused, stageFile, uploadsDir } from '@/uploads/store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  if ((await currentUser()) === undefined) {
    return Response.json({ error: 'You are signed out. Sign in again.' }, { status: 401 });
  }
  const length = request.headers.get('content-length');
  if (length !== null && Number(length) > MAX_BODY_BYTES) {
    return Response.json({ error: TOO_LARGE_MESSAGE }, { status: 413 });
  }
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get('file');
  } catch {
    // A body cut short by a size limit fails to parse: say so when it was large.
    if (length !== null && Number(length) > MAX_UPLOAD_BYTES) {
      return Response.json({ error: TOO_LARGE_MESSAGE }, { status: 413 });
    }
    return Response.json({ error: 'No file was received.' }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: 'No file was received.' }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return Response.json({ error: TOO_LARGE_MESSAGE }, { status: 413 });
  }
  try {
    const staged = await stageFile(
      uploadsDir(),
      file.name,
      new Uint8Array(await file.arrayBuffer()),
      new Date(),
    );
    return Response.json(staged);
  } catch (error) {
    if (error instanceof UploadRefused) {
      return Response.json({ error: error.message }, { status: 422 });
    }
    throw error;
  }
}
