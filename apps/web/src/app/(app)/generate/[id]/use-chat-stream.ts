/**
 * The browser side of one AI chat turn (S10g spec §6): posts the message to the chat route, reads
 * its `data:` frames and builds the live turn the chat panel shows while the reply streams in.
 * Events are typed only: nothing from the generation or compliance packages ships to the browser.
 *
 * The stream logic is plain functions (`parseSse`, `nextLive`, `runChatStream`), unit-tested with
 * a mocked fetch; `useChatStream` only holds their state for React.
 */
import type { ChatStreamEvent, DraftKind, NoticeKind, StepEvent } from '@betpromo/generation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, ChatMessageStatus } from '@/data/generation-store.ts';
import { CHAT_FAILED, MESSAGE_TOO_LONG, REPLY_FAILED } from '../copy.ts';

/** The turn on its way: the operator's message and the reply as far as it has streamed. */
export interface LiveTurn {
  readonly message: string;
  /** Each step once, in the order it started, with its latest state. */
  readonly steps: readonly StepEvent[];
  readonly thinking: string;
  readonly text: string;
  readonly drafts: readonly { kind: DraftKind; text: string }[];
  readonly notices: readonly { kind: NoticeKind; detail?: string }[];
  /** When the operator sent the message (ms since the epoch). */
  readonly startedAt: number;
}

export type ChangeEvent = Extract<ChatStreamEvent, { type: 'change' }>;
export type ErrorCode = Extract<ChatStreamEvent, { type: 'error' }>['code'];

/** How a request ended. `started`: the stream was open, so the server may have stored a reply. */
export type StreamEnd =
  | { readonly kind: 'done' }
  | { readonly kind: 'stopped' }
  | { readonly kind: 'failed'; readonly message: string; readonly started: boolean };

/**
 * What the screen does once a request has ended.
 * - `error`: the plain error under the input, if any.
 * - `keep`: the status the turn is shown with while the stored chat lacks it (a stop: the server
 *   stores the partial reply after the request ended); undefined when nothing was stored at all
 *   (refused before the stream).
 * The stored screen is read again after every end, whatever it was.
 */
export interface TurnEnd {
  readonly error: string | undefined;
  readonly keep: ChatMessageStatus | undefined;
}

/**
 * How a request's end shows. `streamError` is the code of an `error` event the stream sent. A
 * failure the stored reply already shows after the reload (`failed` as an empty failed reply,
 * `refused` as its notice) is not repeated under the input.
 */
export function endTurn(end: StreamEnd, streamError: ErrorCode | undefined): TurnEnd {
  switch (end.kind) {
    case 'done':
      return {
        error: streamError === 'too_long' ? MESSAGE_TOO_LONG : undefined,
        keep: streamError === 'failed' ? 'failed' : 'complete',
      };
    case 'stopped':
      return { error: undefined, keep: 'stopped' };
    case 'failed':
      // Once the stream started, a failed reply is on screen (stored or kept) and says so itself.
      return end.started
        ? { error: undefined, keep: 'failed' }
        : { error: end.message, keep: undefined };
  }
}

/**
 * The events in `chunk`, read after the unfinished frame `carry` left by the chunk before. A frame
 * ends at a blank line; what follows the last one is returned as the new carry. A frame that is not
 * one JSON `data:` line is skipped.
 */
export function parseSse(
  chunk: string,
  carry: string,
): { events: ChatStreamEvent[]; carry: string } {
  const frames = (carry + chunk).replace(/\r\n/g, '\n').split('\n\n');
  const rest = frames.pop() ?? '';
  const events: ChatStreamEvent[] = [];
  for (const frame of frames) {
    const data = frame
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice('data:'.length).trimStart())
      .join('\n');
    if (data === '') continue;
    try {
      events.push(JSON.parse(data) as ChatStreamEvent);
    } catch {
      // Not ours: the route only sends JSON frames.
    }
  }
  return { events, carry: rest };
}

export const newLive = (message: string, startedAt: number): LiveTurn => ({
  message,
  steps: [],
  thinking: '',
  text: '',
  drafts: [],
  notices: [],
  startedAt,
});

/** The live turn after one event. `change`, `error` and `done` are the screen's to handle. */
export function nextLive(live: LiveTurn, event: ChatStreamEvent): LiveTurn {
  switch (event.type) {
    case 'step': {
      const at = live.steps.findIndex((s) => s.id === event.id);
      const steps =
        at === -1 ? [...live.steps, event] : live.steps.map((s, i) => (i === at ? event : s));
      return { ...live, steps };
    }
    case 'thinking':
      return { ...live, thinking: live.thinking + event.delta };
    case 'text':
      return { ...live, text: live.text + event.delta };
    case 'draft':
      return { ...live, drafts: [...live.drafts, { kind: event.kind, text: event.text }] };
    case 'notice':
      return {
        ...live,
        notices: [
          ...live.notices,
          { kind: event.kind, ...(event.detail === undefined ? {} : { detail: event.detail }) },
        ],
      };
    default:
      return live;
  }
}

/**
 * The live turn as the two messages the server stores for it, for a turn whose stored messages
 * cannot be read back yet (a stop: the server stores the partial reply after the request ended).
 * The next reload replaces them with the stored ones.
 */
export function liveMessages(
  live: LiveTurn,
  status: ChatMessageStatus,
  endedAt: number,
): [ChatMessage, ChatMessage] {
  const id = `${LIVE_ID}${String(live.startedAt)}`;
  return [
    {
      id: `${id}-user`,
      role: 'user',
      text: live.message,
      status: 'complete',
      createdAt: new Date(live.startedAt).toISOString(),
    },
    {
      id: `${id}-reply`,
      role: 'assistant',
      text: live.text,
      ...(live.steps.length === 0
        ? {}
        : {
            steps: live.steps.map((s) => ({
              code: s.code,
              ...(s.detail === undefined ? {} : { detail: s.detail }),
            })),
          }),
      ...(live.thinking === '' ? {} : { thinking: live.thinking }),
      ...(live.drafts.length === 0 ? {} : { drafts: live.drafts }),
      ...(live.notices.length === 0 ? {} : { notices: live.notices }),
      status,
      createdAt: new Date(endedAt).toISOString(),
    },
  ];
}

/** The id prefix of a message shown from a live turn: never a stored message. */
export const LIVE_ID = 'live-';

/** Whether a message on screen was stored (not shown from a live turn). */
export const isStored = (message: ChatMessage): boolean => !message.id.startsWith(LIVE_ID);

const isAbort = (error: unknown, signal: AbortSignal): boolean =>
  signal.aborted || (error instanceof Error && error.name === 'AbortError');

/** The plain error of a response refused before the stream: the route's `{ error }` text. */
async function refusalText(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    const error = (body as { error?: unknown } | null)?.error;
    return typeof error === 'string' && error !== '' ? error : CHAT_FAILED;
  } catch {
    return CHAT_FAILED;
  }
}

/**
 * Posts `body` to the chat route and hands each streamed event to `onEvent`, in order. Resolves
 * when the stream ends; never rejects. A stop through `signal` ends as `stopped`.
 */
export async function runChatStream(
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  url: string,
  body: { readonly message: string },
  onEvent: (event: ChatStreamEvent) => void,
  signal: AbortSignal,
): Promise<StreamEnd> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    return isAbort(error, signal)
      ? { kind: 'stopped' }
      : { kind: 'failed', message: CHAT_FAILED, started: false };
  }
  if (!response.ok || response.body === null) {
    return { kind: 'failed', message: await refusalText(response), started: false };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let carry = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      // At the close, a last frame sent without its blank line still counts.
      const parsed = parseSse(
        done ? `${decoder.decode()}\n\n` : decoder.decode(value, { stream: true }),
        carry,
      );
      carry = parsed.carry;
      for (const event of parsed.events) {
        onEvent(event);
        if (event.type === 'done') {
          await reader.cancel().catch(() => undefined);
          return { kind: 'done' };
        }
      }
      if (done) break;
    }
  } catch (error) {
    if (isAbort(error, signal)) return { kind: 'stopped' };
    return { kind: 'failed', message: REPLY_FAILED, started: true };
  }
  // The message was sent and the stream broke off: the answer, not the message, failed.
  return signal.aborted
    ? { kind: 'stopped' }
    : { kind: 'failed', message: REPLY_FAILED, started: true };
}

export interface ChatStreamHandlers {
  /** A change was saved: the promotion and its compliance as stored after it. */
  onChange(event: ChangeEvent): void;
  /**
   * The request ended, however it ended: read the stored screen again. `keep` is the status to
   * show the turn with while the stored chat lacks it (see `TurnEnd`). The live turn stays on
   * screen until this resolves, so nothing flickers.
   */
  onEnd(turn: LiveTurn, keep: ChatMessageStatus | undefined): Promise<void> | void;
}

/**
 * One chat turn at a time on `promotionId`: `send` starts one, `stop` aborts it. `live` is the
 * turn on its way; `error` the plain error of the last turn.
 */
export function useChatStream(
  promotionId: string,
  handlers: ChatStreamHandlers,
): {
  live: LiveTurn | undefined;
  error: string | undefined;
  send(message: string): void;
  stop(): void;
  busy: boolean;
} {
  const [live, setLive] = useState<LiveTurn | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const running = useRef<AbortController | undefined>(undefined);

  // Leaving the page stops the turn; the server stores what it had.
  useEffect(() => () => running.current?.abort(), []);

  const send = useCallback(
    (message: string) => {
      if (running.current !== undefined) return;
      const controller = new AbortController();
      running.current = controller;
      let turn = newLive(message, Date.now());
      let streamError: ErrorCode | undefined;
      setLive(turn);
      setError(undefined);
      setBusy(true);
      void (async () => {
        const end = await runChatStream(
          (url, init) => fetch(url, init),
          `/api/generate/${encodeURIComponent(promotionId)}/chat`,
          { message },
          (event) => {
            if (event.type === 'change') handlers.onChange(event);
            if (event.type === 'error') streamError = event.code;
            turn = nextLive(turn, event);
            setLive(turn);
          },
          controller.signal,
        );
        const outcome = endTurn(end, streamError);
        try {
          await handlers.onEnd(turn, outcome.keep);
        } catch {
          // The reload failed: the screen keeps what it shows; the next turn reloads again.
        }
        running.current = undefined;
        setError(outcome.error);
        setLive(undefined);
        setBusy(false);
      })();
    },
    [promotionId, handlers],
  );

  const stop = useCallback(() => running.current?.abort(), []);

  return { live, error, send, stop, busy };
}
