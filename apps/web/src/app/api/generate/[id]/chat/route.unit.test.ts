import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as GenerationStore from '@/data/generation-store.ts';

// No session store, no database and no turn in a unit test: they are spies, so a call is seen.
const { currentUser, dbPool, runChatTurn } = vi.hoisted(() => ({
  currentUser: vi.fn(),
  dbPool: vi.fn(),
  runChatTurn: vi.fn(),
}));
vi.mock('@/auth/current.ts', () => ({ currentUser }));
vi.mock('@/lib/db.ts', () => ({ dbPool }));
vi.mock('@/server/ai/chat-turn.ts', () => ({ runChatTurn }));
// The real lookup, wrapped so the stream test can say "found" without a database.
vi.mock('@/data/generation-store.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof GenerationStore>();
  return { ...actual, loadGeneratedPromotion: vi.fn(actual.loadGeneratedPromotion) };
});

const { POST } = await import('./route.ts');
const { CHAT_FAILED, MESSAGE_TOO_LONG, PROMOTION_NOT_FOUND, SIGNED_OUT } =
  await import('@/app/(app)/generate/copy.ts');
const { loadGeneratedPromotion } = await import('@/data/generation-store.ts');
const { MAX_MESSAGE_LENGTH } = await import('@/lib/chat-limits.ts');

/** A pool whose client answers every query with `rows`; it records the queries it gets. */
function pool(rows: readonly unknown[] = []) {
  const query = vi.fn(() => Promise.resolve({ rows }));
  const release = vi.fn();
  dbPool.mockReturnValue({ connect: () => Promise.resolve({ query, release }) });
  return { query, release };
}

const post = (id: string, body: string): Promise<Response> =>
  POST(new Request('http://localhost/api/generate/x/chat', { method: 'POST', body }), {
    params: Promise.resolve({ id }),
  });

describe('POST /api/generate/[id]/chat input checks', () => {
  beforeEach(() => {
    currentUser.mockReset();
    dbPool.mockReset();
    runChatTurn.mockReset();
    currentUser.mockResolvedValue({ userId: 'u1' });
  });

  it('answers 401 when signed out, before reading anything', async () => {
    currentUser.mockResolvedValue(undefined);
    const response = await post('1', JSON.stringify({ message: 'hi' }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: SIGNED_OUT });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(dbPool).not.toHaveBeenCalled();
  });

  it.each([
    ['a body that is not JSON', '1', 'not json', CHAT_FAILED],
    ['no message', '1', JSON.stringify({}), CHAT_FAILED],
    ['a message that is not text', '1', JSON.stringify({ message: 7 }), CHAT_FAILED],
    ['an empty message', '1', JSON.stringify({ message: '   ' }), CHAT_FAILED],
    ['an id that is too long', '1'.repeat(21), JSON.stringify({ message: 'hi' }), CHAT_FAILED],
    [
      'a message that is too long',
      '1',
      JSON.stringify({ message: 'x'.repeat(MAX_MESSAGE_LENGTH + 1) }),
      MESSAGE_TOO_LONG,
    ],
  ])('answers 400 for %s, before the database', async (_case, id, body, error) => {
    const response = await post(id, body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
    expect(dbPool).not.toHaveBeenCalled();
  });

  it('reaches the database for a valid request (the spy sees the call)', async () => {
    dbPool.mockReturnValueOnce({ connect: () => Promise.reject(new Error('no database here')) });
    await expect(post('1', JSON.stringify({ message: 'hi' }))).rejects.toThrow('no database here');
    expect(dbPool).toHaveBeenCalledTimes(1);
  });

  it('answers 404 for an id that is not a promotion id, without a query', async () => {
    const db = pool();
    const response = await post('abc', JSON.stringify({ message: 'hi' }));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: PROMOTION_NOT_FOUND });
    expect(db.query).not.toHaveBeenCalled();
    expect(db.release).toHaveBeenCalledTimes(1);
    expect(runChatTurn).not.toHaveBeenCalled();
  });

  it('answers 404 for a promotion that does not exist', async () => {
    const db = pool([]);
    const response = await post('999', JSON.stringify({ message: 'hi' }));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: PROMOTION_NOT_FOUND });
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.release).toHaveBeenCalledTimes(1);
    expect(runChatTurn).not.toHaveBeenCalled();
  });
});

describe('POST /api/generate/[id]/chat stream', () => {
  it('streams the turn as server-sent events, never cached', async () => {
    currentUser.mockResolvedValue({ userId: 'u1' });
    runChatTurn.mockReset();
    runChatTurn.mockImplementation(
      (_deps: unknown, _id: string, _message: string, emit: (e: unknown) => void) => {
        emit({ type: 'text', delta: 'Hi.' });
        emit({ type: 'done' });
        return Promise.resolve();
      },
    );
    // Found: the route only asks whether the promotion exists.
    vi.mocked(loadGeneratedPromotion).mockResolvedValueOnce({ id: '7' } as never);
    pool();
    const response = await post('7', JSON.stringify({ message: '  Make it 40x  ' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/event-stream');
    // No proxy may cache, rewrite or hold back the events.
    expect(response.headers.get('Cache-Control')).toBe('no-store, no-transform');
    expect(response.headers.get('X-Accel-Buffering')).toBe('no');
    expect(await response.text()).toBe(
      'data: {"type":"text","delta":"Hi."}\n\ndata: {"type":"done"}\n\n',
    );
    expect(runChatTurn).toHaveBeenCalledTimes(1);
    expect(runChatTurn.mock.calls[0]?.slice(1, 3)).toEqual(['7', 'Make it 40x']);
  });
});

describe('POST /api/generate/[id]/chat stop', () => {
  /** Starts a turn that runs until stopped; returns the response and the turn's signal. */
  async function running(request?: Request) {
    currentUser.mockResolvedValue({ userId: 'u1' });
    runChatTurn.mockReset();
    let turnSignal: AbortSignal | undefined;
    runChatTurn.mockImplementation(
      (_deps: unknown, _id: string, _message: string, _emit: unknown, signal: AbortSignal) => {
        turnSignal = signal;
        return new Promise<void>((resolve) => {
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
      },
    );
    vi.mocked(loadGeneratedPromotion).mockResolvedValueOnce({ id: '7' } as never);
    pool();
    const response = await POST(
      request ??
        new Request('http://localhost/api/generate/7/chat', {
          method: 'POST',
          body: JSON.stringify({ message: 'hi' }),
        }),
      { params: Promise.resolve({ id: '7' }) },
    );
    // The stream starts the turn at once.
    await vi.waitFor(() => {
      expect(turnSignal).toBeDefined();
    });
    return { response, signal: () => turnSignal as AbortSignal };
  }

  it('cancelling the response stream stops the turn', async () => {
    const { response, signal } = await running();
    expect(signal().aborted).toBe(false);
    await response.body?.cancel();
    expect(signal().aborted).toBe(true);
  });

  it('the request going away stops the turn', async () => {
    const gone = new AbortController();
    const { signal } = await running(
      new Request('http://localhost/api/generate/7/chat', {
        method: 'POST',
        body: JSON.stringify({ message: 'hi' }),
        signal: gone.signal,
      }),
    );
    expect(signal().aborted).toBe(false);
    gone.abort();
    expect(signal().aborted).toBe(true);
  });
});
