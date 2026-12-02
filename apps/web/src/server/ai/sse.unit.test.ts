import type { ChatStreamEvent } from '@betpromo/generation';
import { describe, expect, it, vi } from 'vitest';
import { sseFrame, sseStream } from './sse.ts';

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let out = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    out += decoder.decode(value, { stream: true });
  }
}

describe('sseFrame', () => {
  it('writes one data line with the JSON event and a blank line', () => {
    expect(sseFrame({ type: 'text', delta: 'Hi' })).toBe('data: {"type":"text","delta":"Hi"}\n\n');
  });
});

describe('sseStream', () => {
  it('streams every emitted event in order and closes when run resolves', async () => {
    const events: ChatStreamEvent[] = [{ type: 'text', delta: 'a' }, { type: 'done' }];
    const text = await readAll(
      sseStream(async (emit) => {
        for (const e of events) emit(e);
      }),
    );
    expect(text).toBe(events.map(sseFrame).join(''));
  });

  it('emits error failed and closes when run throws', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const text = await readAll(
      sseStream(async (emit) => {
        emit({ type: 'text', delta: 'a' });
        throw new Error('boom');
      }),
    );
    expect(text).toBe(
      sseFrame({ type: 'text', delta: 'a' }) + sseFrame({ type: 'error', code: 'failed' }),
    );
    expect(logged).toHaveBeenCalledWith('chat stream failed', expect.any(Error));
    logged.mockRestore();
  });

  it('calls onCancel when the reader cancels', async () => {
    const onCancel = vi.fn();
    const stream = sseStream(() => new Promise<void>(() => undefined), onCancel);
    expect(onCancel).not.toHaveBeenCalled();
    await stream.cancel();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('ignores events emitted after the reader cancelled', async () => {
    let emitLater: ((e: ChatStreamEvent) => void) | undefined;
    let finish: () => void = () => undefined;
    const stream = sseStream(
      (emit) =>
        new Promise<void>((resolve) => {
          emitLater = emit;
          finish = resolve;
        }),
    );
    await stream.cancel();
    expect(() => emitLater?.({ type: 'done' })).not.toThrow();
    finish();
  });
});
