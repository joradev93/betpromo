/**
 * Server-sent events for the chat route (S10g spec §3). Each chat event is one `data:` frame of
 * JSON. The stream closes when the turn ends; a turn that throws ends with `error failed`, so the
 * browser always learns how the stream ended.
 */
import type { ChatStreamEvent } from '@betpromo/generation';

/** One event as an SSE frame. */
export function sseFrame(event: ChatStreamEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/**
 * A byte stream that carries every event `run` emits, in order. Events emitted after the browser
 * went away are dropped. `onCancel` runs when the reader cancels the stream, so the caller can stop
 * `run` through its abort signal.
 */
export function sseStream(
  run: (emit: (e: ChatStreamEvent) => void) => Promise<void>,
  onCancel?: () => void,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let closed = false;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: ChatStreamEvent): void => {
        if (!closed) controller.enqueue(encoder.encode(sseFrame(event)));
      };
      const close = (): void => {
        if (closed) return;
        closed = true;
        controller.close();
      };
      // Not awaited: the browser reads events while the turn runs.
      void run(emit).then(close, (error: unknown) => {
        console.error('chat stream failed', error);
        emit({ type: 'error', code: 'failed' });
        close();
      });
    },
    cancel() {
      closed = true;
      onCancel?.();
    },
  });
}
