import { beforeEach, describe, expect, it, vi } from 'vitest';

// No session store, no database and no turn in a unit test: they are spies, so a call is seen.
const { currentUser, dbPool, runLineChatTurn, loadWorkspace } = vi.hoisted(() => ({
  currentUser: vi.fn(),
  dbPool: vi.fn(),
  runLineChatTurn: vi.fn(),
  loadWorkspace: vi.fn(),
}));
vi.mock('@/auth/current.ts', () => ({ currentUser }));
vi.mock('@/lib/db.ts', () => ({ dbPool }));
vi.mock('@/server/ai/line-chat-turn.ts', () => ({ runLineChatTurn }));
vi.mock('@/data/workspace.ts', () => ({ loadWorkspace }));

const { POST } = await import('./route.ts');
const { CHAT_FAILED, MESSAGE_TOO_LONG, SIGNED_OUT } = await import('@/app/(app)/generate/copy.ts');
const { LINE_NOT_FOUND } = await import('@/app/(app)/compare/[vertical]/[row]/[form]/copy.ts');
const { MAX_MESSAGE_LENGTH } = await import('@/lib/chat-limits.ts');

const LINE = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' };

function pool() {
  const release = vi.fn();
  dbPool.mockReturnValue({ connect: () => Promise.resolve({ query: vi.fn(), release }) });
  return { release };
}

const post = (body: string, params: Record<string, string> = LINE): Promise<Response> =>
  POST(new Request('http://localhost/api/lines/x/chat', { method: 'POST', body }), {
    params: Promise.resolve(params as typeof LINE),
  });

describe('POST /api/lines/[vertical]/[row]/[form]/chat', () => {
  beforeEach(() => {
    currentUser.mockReset();
    dbPool.mockReset();
    runLineChatTurn.mockReset();
    loadWorkspace.mockReset();
    currentUser.mockResolvedValue({ userId: 'u1' });
    loadWorkspace.mockResolvedValue({ verticals: ['casino'] });
  });

  it('answers 401 when signed out, before reading anything', async () => {
    currentUser.mockResolvedValue(undefined);
    const response = await post(JSON.stringify({ message: 'hi' }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: SIGNED_OUT });
    expect(dbPool).not.toHaveBeenCalled();
  });

  it.each([
    ['a body that is not JSON', 'not json', CHAT_FAILED],
    ['an empty message', JSON.stringify({ message: '  ' }), CHAT_FAILED],
    [
      'a message that is too long',
      JSON.stringify({ message: 'x'.repeat(MAX_MESSAGE_LENGTH + 1) }),
      MESSAGE_TOO_LONG,
    ],
  ])('answers 400 for %s', async (_case, body, error) => {
    const response = await post(body);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
  });

  it.each([
    ['an unknown row', { ...LINE, row: 'nope' }],
    ['a vertical the operator does not run', { ...LINE, vertical: 'live_casino' }],
  ])('answers 404 for %s, and runs no turn', async (_case, params) => {
    const db = pool();
    const response = await post(JSON.stringify({ message: 'hi' }), params);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: LINE_NOT_FOUND });
    expect(db.release).toHaveBeenCalledTimes(1);
    expect(runLineChatTurn).not.toHaveBeenCalled();
  });

  it('streams the turn of the line as server-sent events, never cached', async () => {
    pool();
    runLineChatTurn.mockImplementation(
      (_deps: unknown, _key: unknown, _message: string, emit: (e: unknown) => void) => {
        emit({ type: 'text', delta: 'Hi.' });
        emit({ type: 'done' });
        return Promise.resolve();
      },
    );
    const response = await post(JSON.stringify({ message: '  Beat them  ' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/event-stream');
    expect(response.headers.get('Cache-Control')).toBe('no-store, no-transform');
    expect(await response.text()).toBe(
      'data: {"type":"text","delta":"Hi."}\n\ndata: {"type":"done"}\n\n',
    );
    expect(runLineChatTurn.mock.calls[0]?.slice(1, 3)).toEqual([LINE, 'Beat them']);
  });
});
