/**
 * The Claude implementation of ModelClient (S03 design 4.3): structured output, cached
 * instructions, streaming for live calls with the server-side refusal fallback, and the Message
 * Batches API (half price, no fallbacks) for the acceptance run. Credentials come from the
 * environment (ANTHROPIC_API_KEY); the model id comes only from the domain models module.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { ModelId } from '@betpromo/domain';
import { PARSER_MODEL } from '@betpromo/domain';
import type {
  BatchItem,
  BatchRunner,
  ModelClient,
  ModelReply,
  ModelRequest,
} from './model-client.ts';

export type Effort = 'low' | 'medium' | 'high';

export interface AdapterOptions {
  readonly effort: Effort;
  /** A catalogue model other than PARSER_MODEL, for model comparisons (design D2). */
  readonly model?: ModelId;
}

export function buildParams(
  req: ModelRequest,
  opts: AdapterOptions,
): Anthropic.MessageCreateParamsNonStreaming {
  return {
    model: opts.model ?? PARSER_MODEL,
    max_tokens: req.maxTokens,
    system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: req.user }],
    output_config: {
      effort: opts.effort,
      format: { type: 'json_schema', schema: { ...req.schema } },
    },
  };
}

export function batchParams(
  id: string,
  req: ModelRequest,
  opts: AdapterOptions,
): Anthropic.Messages.Batches.BatchCreateParams.Request {
  return { custom_id: id, params: buildParams(req, opts) };
}

interface MessageLike {
  readonly model: string;
  readonly stop_reason: string | null;
  readonly content: readonly { readonly type: string; readonly text?: string }[];
  readonly usage: {
    readonly input_tokens: number;
    readonly output_tokens: number;
    readonly cache_read_input_tokens?: number | null;
    readonly cache_creation_input_tokens?: number | null;
  };
}

export function toReply(message: MessageLike): ModelReply {
  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('');
  return {
    ok: true,
    text,
    stopReason: message.stop_reason ?? 'unknown',
    model: message.model,
    usage: {
      input_tokens: message.usage.input_tokens,
      output_tokens: message.usage.output_tokens,
      cache_read_input_tokens: message.usage.cache_read_input_tokens ?? null,
      cache_creation_input_tokens: message.usage.cache_creation_input_tokens ?? null,
    },
  };
}

export function errorReply(error: unknown): ModelReply {
  if (error instanceof Anthropic.APIError) {
    const body: unknown = error.error;
    const nested =
      typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;
    const type =
      typeof nested === 'object' && nested !== null && 'type' in nested ? nested.type : undefined;
    return {
      ok: false,
      error: `HTTP ${String(error.status)}: ${error.message}`,
      ...(error.status === undefined ? {} : { status: error.status }),
      ...(typeof type === 'string' ? { errorType: type } : {}),
    };
  }
  return { ok: false, error: error instanceof Error ? error.message : String(error) };
}

/** Live calls: streamed, with the server-side fallback when the model declines. */
export function anthropicClient(
  opts: AdapterOptions,
  sdk: Anthropic = new Anthropic(),
): ModelClient {
  return {
    async complete(req) {
      try {
        const stream = sdk.beta.messages.stream({
          ...buildParams(req, opts),
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        });
        return toReply(await stream.finalMessage());
      } catch (error) {
        return errorReply(error);
      }
    },
  };
}

/** Acceptance runs: one Message Batch per round, polled until it ends. */
export function anthropicBatchRunner(
  opts: AdapterOptions & { readonly pollMs?: number; readonly onPoll?: (status: string) => void },
  sdk: Anthropic = new Anthropic(),
): BatchRunner {
  return async (items: readonly BatchItem[]) => {
    const batch = await sdk.messages.batches.create({
      requests: items.map((i) => batchParams(i.id, i.req, opts)),
    });
    for (;;) {
      const current = await sdk.messages.batches.retrieve(batch.id);
      opts.onPoll?.(
        `${current.processing_status}: ${current.request_counts.processing} processing, ${current.request_counts.succeeded} done`,
      );
      if (current.processing_status === 'ended') break;
      await new Promise((resolve) => setTimeout(resolve, opts.pollMs ?? 30_000));
    }
    const replies = new Map<string, ModelReply>();
    for await (const result of await sdk.messages.batches.results(batch.id)) {
      const r = result.result;
      replies.set(
        result.custom_id,
        r.type === 'succeeded' ? toReply(r.message) : { ok: false, error: `batch item ${r.type}` },
      );
    }
    return replies;
  };
}
