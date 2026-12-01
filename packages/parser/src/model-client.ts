/**
 * The parser's only view of a language model. The Anthropic adapter (anthropic.ts) is one
 * implementation; unit tests use scripted fakes, so no test ever calls a real model.
 */
import type { TokenUsage } from '@betpromo/domain';

export type Usage = TokenUsage;

export interface ModelRequest {
  readonly system: string;
  readonly user: string;
  readonly schema: Readonly<Record<string, unknown>>;
  readonly maxTokens: number;
  /**
   * Which independent pass over the page this request belongs to (two-pass consensus, extract.ts);
   * absent means the first. Model adapters ignore it; a recording proxy keys on it, so the second
   * pass gets its own answer.
   */
  readonly pass?: number;
}

export type ModelReply =
  | {
      readonly ok: true;
      readonly text: string;
      readonly stopReason: string;
      readonly usage: Usage;
      /** The model that answered, as the API reports it. Absent in fakes and old recordings. */
      readonly model?: string;
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly usage?: Usage;
      /** HTTP status and API error type, when the API gave them (anthropic.ts errorReply). */
      readonly status?: number;
      readonly errorType?: string;
    };

export interface ModelClient {
  complete(req: ModelRequest): Promise<ModelReply>;
}

export interface BatchItem {
  readonly id: string;
  readonly req: ModelRequest;
}

/** Sends many requests at once (a Message Batch) and returns one reply per id. */
export type BatchRunner = (items: readonly BatchItem[]) => Promise<ReadonlyMap<string, ModelReply>>;

/**
 * A ModelClient that collects the requests made in the same tick — the first call of every page
 * started together — and sends them as one batch. Repairs, which pages make after their first
 * answer, form the next batch. The same extraction code thus runs live or batched.
 */
export function batchingClient(run: BatchRunner): ModelClient {
  let queue: { item: BatchItem; resolve: (reply: ModelReply) => void }[] = [];
  let scheduled = false;
  let next = 0;

  const flush = async (): Promise<void> => {
    scheduled = false;
    const taken = queue;
    queue = [];
    try {
      const replies = await run(taken.map((t) => t.item));
      for (const t of taken) {
        t.resolve(
          replies.get(t.item.id) ?? { ok: false, error: `no batch result for ${t.item.id}` },
        );
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      for (const t of taken) t.resolve({ ok: false, error: `batch failed: ${reason}` });
    }
  };

  return {
    complete(req) {
      return new Promise((resolve) => {
        next += 1;
        queue.push({ item: { id: `r${next}`, req }, resolve });
        if (!scheduled) {
          scheduled = true;
          setTimeout(() => void flush(), 0);
        }
      });
    },
  };
}
