/**
 * The Claude implementation of the chat `ChatModel` port (S10g spec §4). It streams one reply with
 * adaptive thinking (summarized), the server-side refusal fallback, cached system blocks and a
 * cached conversation prefix. Server only: it is the one web module that reads ANTHROPIC_API_KEY
 * (owner decision C8); the key is never logged and never reaches the browser. The model id comes
 * only from the domain models module.
 */
import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { CHAT_MODEL } from '@betpromo/domain';
import type {
  ChatModel,
  ChatUsage,
  ModelCall,
  ModelEvent,
  ModelMessage,
  StopReason,
  UsageIteration,
} from '@betpromo/generation';
import { E2E_CHAT_SCRIPT, StoppedCallError, scriptedChatModel } from '@betpromo/generation';

type Params = Parameters<Anthropic['beta']['messages']['stream']>[0];
type MessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type ContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;

/** The most output one model call may produce (spec §7). */
export const CHAT_MAX_TOKENS = 16000;

/** How many scripted turns one e2e fake model can answer. */
const E2E_TURNS = 10;

const EPHEMERAL = { type: 'ephemeral' } as const;

/** Thinking blocks cannot carry cache_control. */
const UNCACHEABLE = new Set(['thinking', 'redacted_thinking']);

/** The message with `cache_control` on its last content block, when that block can carry it. */
function withCacheBreakpoint(message: ModelMessage): MessageParam {
  if (typeof message.content === 'string') {
    return {
      role: message.role,
      content: [{ type: 'text', text: message.content, cache_control: EPHEMERAL }],
    };
  }
  const blocks = message.content as readonly ContentBlockParam[];
  const last = blocks.at(-1);
  if (last === undefined || UNCACHEABLE.has(last.type)) return toParam(message);
  return {
    role: message.role,
    content: [...blocks.slice(0, -1), { ...last, cache_control: EPHEMERAL } as ContentBlockParam],
  };
}

function toParam(message: ModelMessage): MessageParam {
  return {
    role: message.role,
    content:
      typeof message.content === 'string'
        ? message.content
        : [...(message.content as readonly ContentBlockParam[])],
  };
}

/**
 * The request for one call. The cache breakpoint in the conversation sits on the last history
 * message: the message just before the final user message, when there is one.
 */
function chatParams(call: ModelCall): Params {
  const marked = call.messages.length - 2;
  return {
    model: CHAT_MODEL,
    max_tokens: CHAT_MAX_TOKENS,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    thinking: { type: 'adaptive', display: 'summarized' },
    output_config: { effort: 'medium' },
    system: call.system.map((b) => ({
      type: 'text' as const,
      text: b.text,
      ...(b.cache ? { cache_control: EPHEMERAL } : {}),
    })),
    tools: call.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.input_schema as Anthropic.Beta.Messages.BetaTool.InputSchema,
      strict: true,
      eager_input_streaming: false,
    })),
    messages: call.messages.map((m, i) => (i === marked ? withCacheBreakpoint(m) : toParam(m))),
  };
}

type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
type ContentBlock = BetaMessage['content'][number];

/** Blocks of a declined attempt that must not be sent back (and no tool_result for its tool use). */
const DECLINED_DROPS = new Set(['thinking', 'redacted_thinking', 'tool_use']);

/**
 * The reply content to keep. After a server-side fallback the content holds the declined attempt's
 * blocks before the last `fallback` block: its thinking, redacted thinking and tool use are left
 * out (the refusals and fallback guide, "continuing the conversation"); the `fallback` block stays
 * in place, because the server checks the turn against it.
 */
function keptContent(content: readonly ContentBlock[]): ContentBlock[] {
  const boundary = content.findLastIndex((b) => b.type === 'fallback');
  return content.filter((b, i) => i > boundary || !DECLINED_DROPS.has(b.type));
}

/** Each model attempt's usage, when the reply took more than one (absent otherwise). */
function iterationsOf(usage: BetaMessage['usage']): UsageIteration[] | undefined {
  // Typed as always present, but an older reply may leave it out.
  const list = usage.iterations ?? [];
  if (list.length === 0) return undefined;
  return list.map((it) => ({
    // A `message` entry may name no model: it ran on the requested one. A compaction entry
    // names none either (the chat does not enable compaction).
    model: 'model' in it && it.model !== null ? it.model : CHAT_MODEL,
    input_tokens: it.input_tokens,
    output_tokens: it.output_tokens,
    cache_read_input_tokens: it.cache_read_input_tokens,
    cache_creation_input_tokens: it.cache_creation_input_tokens,
  }));
}

function stopReason(raw: string | null): StopReason {
  return raw === 'end_turn' || raw === 'tool_use' || raw === 'max_tokens' || raw === 'refusal'
    ? raw
    : 'other';
}

/**
 * What a reply has used so far, from its stream: the input that `message_start` reports and the
 * output so far. The API counts output only at the end (`message_delta`), so until then the output
 * is the streamed bytes (each token covers at least one byte). The reasoning arrives as a summary,
 * so the thinking actually billed can exceed it; the reported count replaces the estimate when it
 * is higher.
 */
class UsageSoFar {
  private start: { usage: BetaMessage['usage']; model: string } | undefined;
  private reported = 0;
  private bytes = 0;

  see(event: Anthropic.Beta.Messages.BetaRawMessageStreamEvent): void {
    if (event.type === 'message_start') {
      this.start = { usage: event.message.usage, model: event.message.model };
      this.reported = event.message.usage.output_tokens;
    } else if (event.type === 'message_delta') {
      this.reported = Math.max(this.reported, event.usage.output_tokens);
    } else if (event.type === 'content_block_delta') {
      const d = event.delta;
      const streamed =
        d.type === 'thinking_delta'
          ? d.thinking
          : d.type === 'text_delta'
            ? d.text
            : d.type === 'input_json_delta'
              ? d.partial_json
              : '';
      this.bytes += Buffer.byteLength(streamed, 'utf8');
    }
  }

  /** Undefined until `message_start` came: then nothing is known about the call. */
  partial(): { usage: ChatUsage; model: string } | undefined {
    if (this.start === undefined) return undefined;
    const { usage, model } = this.start;
    return {
      model,
      usage: {
        input_tokens: usage.input_tokens,
        output_tokens: Math.max(this.reported, this.bytes),
        cache_read_input_tokens: usage.cache_read_input_tokens,
        cache_creation_input_tokens: usage.cache_creation_input_tokens,
      },
    };
  }
}

/** The chat model over the given SDK client. */
export function anthropicChatModel(client: Anthropic): ChatModel {
  return {
    async *stream(call: ModelCall): AsyncIterable<ModelEvent> {
      const stream = client.beta.messages.stream(
        chatParams(call),
        call.signal === undefined ? {} : { signal: call.signal },
      );
      const soFar = new UsageSoFar();
      let message: BetaMessage;
      try {
        for await (const event of stream) {
          soFar.see(event);
          if (event.type !== 'content_block_delta') continue;
          if (event.delta.type === 'thinking_delta') {
            yield { type: 'thinking', delta: event.delta.thinking };
          } else if (event.delta.type === 'text_delta') {
            yield { type: 'text', delta: event.delta.text };
          }
        }
        message = await stream.finalMessage();
      } catch (error) {
        // A stop after the reply started: say what it used, so it is not counted at its worst case.
        const partial = call.signal?.aborted === true ? soFar.partial() : undefined;
        if (partial !== undefined) throw new StoppedCallError(partial, { cause: error });
        throw error;
      }
      const content = keptContent(message.content);
      const iterations = iterationsOf(message.usage);
      yield {
        type: 'end',
        stop: stopReason(message.stop_reason),
        content,
        toolUses: content.flatMap((b) =>
          b.type === 'tool_use' ? [{ id: b.id, name: b.name, input: b.input }] : [],
        ),
        usage: {
          input_tokens: message.usage.input_tokens,
          output_tokens: message.usage.output_tokens,
          cache_read_input_tokens: message.usage.cache_read_input_tokens,
          cache_creation_input_tokens: message.usage.cache_creation_input_tokens,
          ...(iterations === undefined ? {} : { iterations }),
        },
        // The model that answered: the fallback model when the requested one declined.
        model: message.model,
      };
    },
  };
}

/**
 * The chat model this server can use: the scripted e2e model when BETPROMO_E2E_FAKE_CHAT is 1
 * (never a paid call), the real model when ANTHROPIC_API_KEY is set, otherwise none (the
 * rule-based interpreter answers).
 */
export function chatModelFromEnv(
  env: Record<string, string | undefined> = process.env,
): ChatModel | undefined {
  if (env['BETPROMO_E2E_FAKE_CHAT'] === '1') {
    return scriptedChatModel(Array.from({ length: E2E_TURNS }, () => E2E_CHAT_SCRIPT).flat());
  }
  const apiKey = env['ANTHROPIC_API_KEY'];
  if (apiKey === undefined || apiKey === '') return undefined;
  // The SDK retries a rate limit and a 5xx twice before the turn fails (spec §4).
  return anthropicChatModel(new Anthropic({ apiKey, maxRetries: 2 }));
}
