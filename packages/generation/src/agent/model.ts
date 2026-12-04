import type { TokenUsage } from '@betpromo/domain';

/** One block of the system prompt. `cache` marks the end of a cacheable prefix. */
export interface SystemBlock {
  readonly text: string;
  readonly cache: boolean;
}

/** One message in the conversation sent to the model. */
export interface ModelMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string | readonly unknown[];
}

/** A tool the model may call. */
export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly input_schema: Record<string, unknown>;
  /** Sent as a strict tool: the API holds the input to the schema. */
  readonly strict: boolean;
}

/** One request to the model. */
export interface ModelCall {
  readonly system: readonly SystemBlock[];
  readonly messages: readonly ModelMessage[];
  readonly tools: readonly ToolDefinition[];
  readonly signal?: AbortSignal;
}

/** The usage of one model attempt inside a reply (a declined attempt, or the one that answered). */
export interface UsageIteration {
  readonly model: string;
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_read_input_tokens: number;
  readonly cache_creation_input_tokens: number;
}

/**
 * A reply's usage. `iterations` is present when the reply took more than one model attempt (a
 * server-side fallback): each attempt is billed at its own model's price. The object is passed on
 * unchanged (the loop hands `end.usage` itself to `afterCall`), so the spend guard can price it.
 */
export interface ChatUsage extends TokenUsage {
  readonly iterations?: readonly UsageIteration[];
}

/** What a call had used when it was stopped part way, at the model that was answering. */
export interface PartialUsage {
  readonly usage: ChatUsage;
  readonly model: string;
}

/**
 * Thrown by a `ChatModel` when its call was stopped (the abort signal fired) after the reply had
 * started, so its usage so far is known. The spend guard settles the call at that cost instead of
 * its worst case. Named `AbortError`, as any other stop.
 */
export class StoppedCallError extends Error {
  override readonly name = 'AbortError';
  readonly partial: PartialUsage;

  constructor(partial: PartialUsage, options?: ErrorOptions) {
    super('The model call was stopped.', options);
    this.partial = partial;
  }
}

export type StopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'refusal' | 'other';

/**
 * What a model streams back. `end` closes one reply. Its `content` holds the assistant message's
 * content blocks exactly as the API returned them (thinking included). They are passed back
 * unchanged inside the same turn.
 */
export type ModelEvent =
  | { readonly type: 'thinking'; readonly delta: string }
  | { readonly type: 'text'; readonly delta: string }
  | {
      readonly type: 'end';
      readonly stop: StopReason;
      readonly content: readonly unknown[];
      readonly toolUses: readonly { id: string; name: string; input: unknown }[];
      readonly usage: ChatUsage;
      readonly model: string;
    };

/** The port to a chat model. The real adapter lives in the web app. This package stays pure. */
export interface ChatModel {
  stream(call: ModelCall): AsyncIterable<ModelEvent>;
}
