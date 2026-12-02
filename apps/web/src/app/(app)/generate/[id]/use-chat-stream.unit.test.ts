/**
 * The browser side of the chat stream (S10g spec §6): reading `data:` frames, building the live
 * turn from events, and how a request ends (done, stopped, refused before the stream, broken).
 * The React hook is a thin wrapper over these; the e2e drives it in a browser.
 */
import type { ChatStreamEvent } from '@betpromo/generation';
import { describe, expect, it } from 'vitest';
import { CHAT_FAILED, MESSAGE_TOO_LONG, REPLY_FAILED } from '../copy.ts';
import type { LiveTurn } from './use-chat-stream.ts';
import {
  endTurn,
  liveMessages,
  newLive,
  nextLive,
  parseSse,
  runChatStream,
} from './use-chat-stream.ts';

const frame = (event: ChatStreamEvent): string => `data: ${JSON.stringify(event)}\n\n`;

/** A fetch whose response streams `chunks`, then closes (or stays open when `hang`). */
function streamingFetch(
  chunks: readonly string[],
  opts: { status?: number; hang?: boolean; json?: unknown } = {},
) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchImpl = (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, init });
    if (opts.status !== undefined && opts.status !== 200) {
      return Promise.resolve(Response.json(opts.json ?? {}, { status: opts.status }));
    }
    const encoder = new TextEncoder();
    const signal = init?.signal ?? undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
        if (opts.hang !== true) controller.close();
        signal?.addEventListener('abort', () => {
          controller.error(new DOMException('The operation was aborted.', 'AbortError'));
        });
      },
    });
    return Promise.resolve(
      new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    );
  };
  return { fetchImpl, calls };
}

describe('parseSse', () => {
  it('reassembles two frames split across chunks', () => {
    const all = frame({ type: 'text', delta: 'Hel' }) + frame({ type: 'text', delta: 'lo' });
    const cut = 13;
    const first = parseSse(all.slice(0, cut), '');
    expect(first.events).toEqual([]);
    const second = parseSse(all.slice(cut), first.carry);
    expect(second.events).toEqual([
      { type: 'text', delta: 'Hel' },
      { type: 'text', delta: 'lo' },
    ]);
    expect(second.carry).toBe('');
  });

  it('keeps a partial frame in carry until its blank line arrives', () => {
    const one = frame({ type: 'done' });
    const { events, carry } = parseSse(`${one}data: {"type":"te`, '');
    expect(events).toEqual([{ type: 'done' }]);
    expect(carry).toBe('data: {"type":"te');
    expect(parseSse('xt","delta":"a"}\n\n', carry).events).toEqual([{ type: 'text', delta: 'a' }]);
  });

  it('skips a frame that is not JSON instead of failing the turn', () => {
    expect(parseSse('data: nope\n\n: comment\n\n', '').events).toEqual([]);
  });
});

describe('nextLive', () => {
  const start: LiveTurn = newLive('wagering 30x', 1000);

  it('builds the live turn from steps, reasoning, text, drafts and notices', () => {
    const events: ChatStreamEvent[] = [
      { type: 'step', id: 's1', code: 'read', state: 'active' },
      { type: 'thinking', delta: 'Look at ' },
      { type: 'thinking', delta: 'the rules.' },
      { type: 'step', id: 's1', code: 'read', state: 'done' },
      {
        type: 'step',
        id: 's2',
        code: 'try_change',
        detail: '0.wagering_requirement',
        state: 'active',
      },
      { type: 'text', delta: 'Done' },
      { type: 'text', delta: '.' },
      { type: 'draft', kind: 'terms', text: '30x wagering.' },
      { type: 'notice', kind: 'unknown_rule', detail: 'OWN-031' },
    ];
    const live = events.reduce(nextLive, start);
    expect(live.message).toBe('wagering 30x');
    expect(live.thinking).toBe('Look at the rules.');
    expect(live.text).toBe('Done.');
    // A step's `done` replaces its `active` in place; a new id is added after it.
    expect(live.steps.map((s) => [s.id, s.state])).toEqual([
      ['s1', 'done'],
      ['s2', 'active'],
    ]);
    expect(live.steps[1]?.detail).toBe('0.wagering_requirement');
    expect(live.drafts).toEqual([{ kind: 'terms', text: '30x wagering.' }]);
    expect(live.notices).toEqual([{ kind: 'unknown_rule', detail: 'OWN-031' }]);
    expect(live.startedAt).toBe(1000);
  });

  it('leaves the turn alone on change, error and done (the screen handles those)', () => {
    expect(nextLive(start, { type: 'done' })).toBe(start);
    expect(nextLive(start, { type: 'error', code: 'failed' })).toBe(start);
  });
});

describe('liveMessages', () => {
  it('turns a stopped live turn into the two messages the server stores for it', () => {
    const events: ChatStreamEvent[] = [
      { type: 'step', id: 's1', code: 'read', state: 'done' },
      { type: 'text', delta: 'Half an ans' },
    ];
    const live = events.reduce(
      nextLive,
      newLive('why 35x?', Date.parse('2026-12-01T09:00:00.000Z')),
    );
    const [user, reply] = liveMessages(live, 'stopped', Date.parse('2026-12-01T09:00:04.000Z'));
    expect(user).toMatchObject({ role: 'user', text: 'why 35x?', status: 'complete' });
    expect(user?.createdAt).toBe('2026-12-01T09:00:00.000Z');
    expect(reply).toMatchObject({
      role: 'assistant',
      text: 'Half an ans',
      status: 'stopped',
      steps: [{ code: 'read' }],
      createdAt: '2026-12-01T09:00:04.000Z',
    });
    // Empty parts stay out, as the store leaves them out.
    expect(reply).not.toHaveProperty('thinking');
    expect(reply).not.toHaveProperty('drafts');
    expect(user?.id).not.toBe(reply?.id);
  });
});

describe('runChatStream', () => {
  it('posts the message as JSON and hands every event over in order, ending on done', async () => {
    const { fetchImpl, calls } = streamingFetch([
      frame({ type: 'step', id: 's1', code: 'read', state: 'active' }),
      frame({ type: 'text', delta: 'Hi' }).slice(0, 9),
      frame({ type: 'text', delta: 'Hi' }).slice(9) + frame({ type: 'done' }),
    ]);
    const seen: ChatStreamEvent[] = [];
    const end = await runChatStream(
      fetchImpl,
      '/api/generate/7/chat',
      { message: 'hi' },
      (e) => seen.push(e),
      new AbortController().signal,
    );
    expect(end).toEqual({ kind: 'done' });
    expect(seen.map((e) => e.type)).toEqual(['step', 'text', 'done']);
    expect(calls[0]?.url).toBe('/api/generate/7/chat');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ message: 'hi' }));
  });

  it('hands a change event over with its promotion, reasons and report', async () => {
    const change = {
      type: 'change',
      patch: { ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 30 }] },
      promotion: { name: 'Welcome' },
      reasons: [],
      report: undefined,
    } as unknown as ChatStreamEvent;
    const { fetchImpl } = streamingFetch([frame(change), frame({ type: 'done' })]);
    const seen: ChatStreamEvent[] = [];
    await runChatStream(
      fetchImpl,
      '/x',
      { message: 'm' },
      (e) => seen.push(e),
      new AbortController().signal,
    );
    expect(seen[0]).toEqual(JSON.parse(JSON.stringify(change)));
  });

  it('a stop aborts the request and ends as stopped', async () => {
    const { fetchImpl, calls } = streamingFetch([frame({ type: 'text', delta: 'Wor' })], {
      hang: true,
    });
    const controller = new AbortController();
    const seen: ChatStreamEvent[] = [];
    const running = runChatStream(
      fetchImpl,
      '/x',
      { message: 'm' },
      (e) => {
        seen.push(e);
        controller.abort();
      },
      controller.signal,
    );
    await expect(running).resolves.toEqual({ kind: 'stopped' });
    expect(calls[0]?.init?.signal?.aborted).toBe(true);
    expect(seen).toEqual([{ type: 'text', delta: 'Wor' }]);
  });

  it('a refusal before the stream ends with the plain error the server sent', async () => {
    const { fetchImpl } = streamingFetch([], { status: 400, json: { error: MESSAGE_TOO_LONG } });
    const end = await runChatStream(
      fetchImpl,
      '/x',
      { message: 'm' },
      () => {},
      new AbortController().signal,
    );
    expect(end).toEqual({ kind: 'failed', message: MESSAGE_TOO_LONG, started: false });
  });

  it('a refusal without a readable error ends with the plain chat error', async () => {
    const { fetchImpl } = streamingFetch([], { status: 500, json: { nope: 1 } });
    const end = await runChatStream(
      fetchImpl,
      '/x',
      { message: 'm' },
      () => {},
      new AbortController().signal,
    );
    expect(end).toEqual({ kind: 'failed', message: CHAT_FAILED, started: false });
  });

  it('a request that cannot be made ends with the plain chat error', async () => {
    const fetchImpl = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));
    const end = await runChatStream(
      fetchImpl,
      '/x',
      { message: 'm' },
      () => {},
      new AbortController().signal,
    );
    expect(end).toEqual({ kind: 'failed', message: CHAT_FAILED, started: false });
  });

  it('a stream that closes without done is broken after it started', async () => {
    const { fetchImpl } = streamingFetch([frame({ type: 'text', delta: 'Half' })]);
    const end = await runChatStream(
      fetchImpl,
      '/x',
      { message: 'm' },
      () => {},
      new AbortController().signal,
    );
    // The message was sent: the answer, not the message, failed.
    expect(end).toEqual({ kind: 'failed', message: REPLY_FAILED, started: true });
  });

  it('a last frame sent without its blank line still counts when the stream closes', async () => {
    const { fetchImpl } = streamingFetch([
      frame({ type: 'text', delta: 'Hi' }),
      `data: ${JSON.stringify({ type: 'done' })}`,
    ]);
    const seen: ChatStreamEvent[] = [];
    const end = await runChatStream(
      fetchImpl,
      '/x',
      { message: 'm' },
      (e) => seen.push(e),
      new AbortController().signal,
    );
    expect(seen).toEqual([{ type: 'text', delta: 'Hi' }, { type: 'done' }]);
    expect(end).toEqual({ kind: 'done' });
  });
});

describe('endTurn', () => {
  it('done: no error under the input for a failure or refusal the stored reply shows', () => {
    expect(endTurn({ kind: 'done' }, undefined)).toEqual({ error: undefined, keep: 'complete' });
    expect(endTurn({ kind: 'done' }, 'failed')).toEqual({ error: undefined, keep: 'failed' });
    expect(endTurn({ kind: 'done' }, 'refused')).toEqual({ error: undefined, keep: 'complete' });
    expect(endTurn({ kind: 'done' }, 'too_long')).toEqual({
      error: MESSAGE_TOO_LONG,
      keep: 'complete',
    });
  });

  it('a stop shows no error and keeps the turn as stopped until the stored chat has it', () => {
    expect(endTurn({ kind: 'stopped' }, undefined)).toEqual({ error: undefined, keep: 'stopped' });
  });

  it('a broken stream keeps the turn as failed; its reply bubble says so, not the input line', () => {
    expect(endTurn({ kind: 'failed', message: REPLY_FAILED, started: true }, undefined)).toEqual({
      error: undefined,
      keep: 'failed',
    });
  });

  it('a refusal before the stream stored nothing: its error, and nothing kept', () => {
    expect(
      endTurn({ kind: 'failed', message: MESSAGE_TOO_LONG, started: false }, undefined),
    ).toEqual({ error: MESSAGE_TOO_LONG, keep: undefined });
  });
});
