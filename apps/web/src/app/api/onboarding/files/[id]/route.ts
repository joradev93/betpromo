/** DELETE /api/onboarding/files/<id> — remove a staged document (S10d). */
import { currentUser } from '@/auth/current.ts';
import { UploadRefused, unstageFile, uploadsDir } from '@/uploads/store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  if ((await currentUser()) === undefined) {
    return Response.json({ error: 'You are signed out. Sign in again.' }, { status: 401 });
  }
  const { id } = await context.params;
  try {
    await unstageFile(uploadsDir(), id);
  } catch (error) {
    if (error instanceof UploadRefused) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
  return new Response(null, { status: 204 });
}
