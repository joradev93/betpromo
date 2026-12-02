/**
 * POST /api/generate/[id]/chat — one AI chat turn on a generated promotion, streamed as
 * Server-Sent Events (S10g spec §1, §6). Body: `{ "message": string }`. Session required; never
 * cached. The input is checked here (signed in, a known promotion, a message that is not empty and
 * not too long); the turn itself lives in `server/ai/chat-turn.ts`. A server action is not used:
 * it cannot stream events.
 */
import { currentUser } from '@/auth/current.ts';
import {
  CHAT_FAILED,
  MESSAGE_TOO_LONG,
  PROMOTION_NOT_FOUND,
  SIGNED_OUT,
} from '@/app/(app)/generate/copy.ts';
import { loadGeneratedPromotion } from '@/data/generation-store.ts';
import { MAX_MESSAGE_LENGTH } from '@/lib/chat-limits.ts';
import { dbPool } from '@/lib/db.ts';
import { chatModelFromEnv } from '@/server/ai/anthropic-chat-model.ts';
import { runChatTurn } from '@/server/ai/chat-turn.ts';
import { sseStream } from '@/server/ai/sse.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store' };
/** The event stream: never cached, never rewritten, never held back by a proxy. */
const EVENT_STREAM = {
  'Content-Type': 'text/event-stream',
  'Cache-Control': 'no-store, no-transform',
  'X-Accel-Buffering': 'no',
};

const refuse = (message: string, status: number): Response =>
  Response.json({ error: message }, { status, headers: NO_STORE });

/** The `message` of a JSON body; undefined for anything else. */
async function messageOf(request: Request): Promise<string | undefined> {
  try {
    const body: unknown = await request.json();
    const message = (body as { message?: unknown } | null)?.message;
    return typeof message === 'string' ? message : undefined;
  } catch {
    return undefined;
  }
}

export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<Response> {
  if ((await currentUser()) === undefined) return refuse(SIGNED_OUT, 401);
  const { id } = await ctx.params;
  const raw = await messageOf(request);
  if (id.length > 20 || raw === undefined) return refuse(CHAT_FAILED, 400);
  const message = raw.trim();
  if (message.length > MAX_MESSAGE_LENGTH) return refuse(MESSAGE_TOO_LONG, 400);
  if (message === '') return refuse(CHAT_FAILED, 400);

  const client = await dbPool().connect();
  try {
    if ((await loadGeneratedPromotion(client, id)) === undefined) {
      return refuse(PROMOTION_NOT_FOUND, 404);
    }
  } finally {
    client.release();
  }

  // Stop stops the turn whichever way it arrives: the request is aborted, or the reader of the
  // event stream cancels it. Changes already saved stay; the partial reply is stored.
  const stop = new AbortController();
  const abort = (): void => {
    stop.abort();
  };
  request.signal.addEventListener('abort', abort, { once: true });
  if (request.signal.aborted) abort();
  const stream = sseStream(
    (emit) =>
      runChatTurn(
        {
          connect: () => dbPool().connect(),
          now: () => new Date(),
          env: process.env,
          model: () => chatModelFromEnv(),
        },
        id,
        message,
        emit,
        stop.signal,
      ).finally(() => {
        request.signal.removeEventListener('abort', abort);
      }),
    abort,
  );
  return new Response(stream, { headers: EVENT_STREAM });
}
