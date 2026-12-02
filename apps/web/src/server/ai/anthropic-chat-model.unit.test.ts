import type Anthropic from '@anthropic-ai/sdk';
import { CHAT_MODEL, MODELS } from '@betpromo/domain';
import type { ModelCall, ModelEvent } from '@betpromo/generation';
import { CHAT_TOOLS, E2E_CHAT_SCRIPT, StoppedCallError } from '@betpromo/generation';
import { describe, expect, it } from 'vitest';
import { CHAT_MAX_TOKENS, anthropicChatModel, chatModelFromEnv } from './anthropic-chat-model.ts';

/** A dated snapshot of the chat model, as the API names the model that answered. */
const ANSWERED = `${CHAT_MODEL}-20261101`;

/** The final message of the recorded reply. */
const FINAL = {
  id: 'msg_1',
  type: 'message',
  role: 'assistant',
  model: ANSWERED,
  stop_reason: 'tool_use',
  stop_sequence: null,
  content: [
    { type: 'thinking', thinking: 'Plan it.', signature: 'sig' },
    { type: 'text', text: 'Changing it.' },
    { type: 'tool_use', id: 'toolu_1', name: 'propose_change', input: { summary: 'x' } },
  ],
  usage: {
    input_tokens: 10,
    output_tokens: 20,
    cache_read_input_tokens: 30,
    cache_creation_input_tokens: 40,
  },
};

/** A recorded stream event sequence, as the SDK yields it. */
const EVENTS = [
  { type: 'message_start', message: { ...FINAL, content: [] } },
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Plan' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: ' it.' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Changing' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: ' it.' } },
  { type: 'content_block_stop', index: 1 },
  { type: 'content_block_start', index: 2, content_block: FINAL.content[2] },
  {
    type: 'content_block_delta',
    index: 2,
    delta: { type: 'input_json_delta', partial_json: '{"summary":"x"}' },
  },
  { type: 'content_block_stop', index: 2 },
  { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 20 } },
  { type: 'message_stop' },
];

interface Recorded {
  body?: Record<string, unknown>;
  options?: { signal?: AbortSignal };
}

function fakeClient(final: object = FINAL): { client: Anthropic; seen: Recorded } {
  const seen: Recorded = {};
  const client = {
    beta: {
      messages: {
        stream(body: Record<string, unknown>, options?: { signal?: AbortSignal }) {
          seen.body = body;
          if (options !== undefined) seen.options = options;
          return {
            async *[Symbol.asyncIterator]() {
              for (const e of EVENTS) yield e;
            },
            finalMessage: async () => final,
          };
        },
      },
    },
  };
  return { client: client as unknown as Anthropic, seen };
}

const call: ModelCall = {
  system: [
    { text: 'rules', cache: false },
    { text: 'fields', cache: true },
    { text: 'workspace', cache: true },
  ],
  messages: [
    { role: 'user', content: 'earlier question' },
    { role: 'assistant', content: [{ type: 'text', text: 'earlier answer' }] },
    { role: 'user', content: 'Lower the wagering.' },
  ],
  tools: CHAT_TOOLS,
};

async function collect(events: AsyncIterable<ModelEvent>): Promise<ModelEvent[]> {
  const out: ModelEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}

describe('anthropicChatModel', () => {
  it('maps thinking and text deltas in order, then ends with the final message', async () => {
    const { client } = fakeClient();
    expect(await collect(anthropicChatModel(client).stream(call))).toEqual([
      { type: 'thinking', delta: 'Plan' },
      { type: 'thinking', delta: ' it.' },
      { type: 'text', delta: 'Changing' },
      { type: 'text', delta: ' it.' },
      {
        type: 'end',
        stop: 'tool_use',
        content: FINAL.content,
        toolUses: [{ id: 'toolu_1', name: 'propose_change', input: { summary: 'x' } }],
        usage: FINAL.usage,
        model: ANSWERED,
      },
    ]);
  });

  it("drops the declined attempt's thinking and tool use before the last fallback block", async () => {
    const declinedThinking = { type: 'thinking', thinking: 'Declined plan.', signature: 's1' };
    const declinedTool = { type: 'tool_use', id: 'toolu_old', name: 'propose_change', input: {} };
    const declinedText = { type: 'text', text: 'Partial.' };
    const fallback = {
      type: 'fallback',
      from: { model: CHAT_MODEL },
      to: { model: MODELS.opus },
      trigger: { type: 'refusal' },
    };
    const answerThinking = { type: 'thinking', thinking: 'New plan.', signature: 's2' };
    const answerText = { type: 'text', text: 'Changing it.' };
    const answerTool = {
      type: 'tool_use',
      id: 'toolu_new',
      name: 'propose_change',
      input: { summary: 'y' },
    };
    const iterations = [
      {
        type: 'message',
        model: null,
        input_tokens: 100,
        output_tokens: 50,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 10,
        cache_creation: null,
      },
      {
        type: 'fallback_message',
        model: MODELS.opus,
        input_tokens: 120,
        output_tokens: 60,
        cache_read_input_tokens: 5,
        cache_creation_input_tokens: 0,
        cache_creation: null,
      },
    ];
    const { client } = fakeClient({
      ...FINAL,
      model: MODELS.opus,
      content: [
        declinedThinking,
        declinedText,
        declinedTool,
        fallback,
        answerThinking,
        answerText,
        answerTool,
      ],
      usage: { ...FINAL.usage, iterations },
    });
    const end = (await collect(anthropicChatModel(client).stream(call))).at(-1);
    expect(end).toEqual({
      type: 'end',
      stop: 'tool_use',
      content: [declinedText, fallback, answerThinking, answerText, answerTool],
      toolUses: [{ id: 'toolu_new', name: 'propose_change', input: { summary: 'y' } }],
      usage: {
        ...FINAL.usage,
        iterations: [
          {
            model: CHAT_MODEL,
            input_tokens: 100,
            output_tokens: 50,
            cache_read_input_tokens: 0,
            cache_creation_input_tokens: 10,
          },
          {
            model: MODELS.opus,
            input_tokens: 120,
            output_tokens: 60,
            cache_read_input_tokens: 5,
            cache_creation_input_tokens: 0,
          },
        ],
      },
      model: MODELS.opus,
    });
  });

  it('reports no iterations when the reply took one attempt', async () => {
    const { client } = fakeClient({ ...FINAL, usage: { ...FINAL.usage, iterations: null } });
    const end = (await collect(anthropicChatModel(client).stream(call))).at(-1);
    expect(end).toMatchObject({ type: 'end', usage: FINAL.usage });
    expect(end?.type === 'end' && 'iterations' in end.usage).toBe(false);
  });

  it.each([
    ['end_turn', 'end_turn'],
    ['max_tokens', 'max_tokens'],
    ['refusal', 'refusal'],
    ['pause_turn', 'other'],
    [null, 'other'],
  ] as const)('maps stop_reason %s to %s', async (raw, stop) => {
    const { client } = fakeClient({ ...FINAL, stop_reason: raw });
    const events = await collect(anthropicChatModel(client).stream(call));
    expect(events.at(-1)).toMatchObject({ type: 'end', stop });
  });

  it('sends the chat request settings', async () => {
    const { client, seen } = fakeClient();
    await collect(anthropicChatModel(client).stream(call));
    expect(seen.body).toMatchObject({
      model: CHAT_MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: 'medium' },
    });
    expect(CHAT_MAX_TOKENS).toBe(16000);
    expect(seen.body?.['tools']).toEqual(
      CHAT_TOOLS.map((t) => ({ ...t, strict: true, eager_input_streaming: false })),
    );
  });

  it('marks cache breakpoints on cached system blocks and the last history message only', async () => {
    const { client, seen } = fakeClient();
    await collect(anthropicChatModel(client).stream(call));
    const ephemeral = { type: 'ephemeral' };
    expect(seen.body?.['system']).toEqual([
      { type: 'text', text: 'rules' },
      { type: 'text', text: 'fields', cache_control: ephemeral },
      { type: 'text', text: 'workspace', cache_control: ephemeral },
    ]);
    expect(seen.body?.['messages']).toEqual([
      { role: 'user', content: 'earlier question' },
      {
        role: 'assistant',
        content: [{ type: 'text', text: 'earlier answer', cache_control: ephemeral }],
      },
      { role: 'user', content: 'Lower the wagering.' },
    ]);
  });

  it('turns a string history message into a cached text block', async () => {
    const { client, seen } = fakeClient();
    const messages = [
      { role: 'assistant', content: 'earlier answer' },
      { role: 'user', content: 'Lower it.' },
    ] as const;
    await collect(anthropicChatModel(client).stream({ ...call, messages }));
    expect(seen.body?.['messages']).toEqual([
      {
        role: 'assistant',
        content: [{ type: 'text', text: 'earlier answer', cache_control: { type: 'ephemeral' } }],
      },
      { role: 'user', content: 'Lower it.' },
    ]);
  });

  it('leaves a history message that ends in a thinking block unmarked', async () => {
    const { client, seen } = fakeClient();
    const thinking = { type: 'thinking', thinking: 'Plan.', signature: 'sig' };
    const messages = [
      { role: 'assistant', content: [thinking] },
      { role: 'user', content: 'Go on.' },
    ] as const;
    await collect(anthropicChatModel(client).stream({ ...call, messages }));
    expect(seen.body?.['messages']).toEqual([
      { role: 'assistant', content: [thinking] },
      { role: 'user', content: 'Go on.' },
    ]);
  });

  it('marks nothing in the messages when there is no history', async () => {
    const { client, seen } = fakeClient();
    const messages = [{ role: 'user', content: 'Lower it.' }] as const;
    await collect(anthropicChatModel(client).stream({ ...call, messages }));
    expect(seen.body?.['messages']).toEqual([{ role: 'user', content: 'Lower it.' }]);
  });

  it('passes the abort signal to the request', async () => {
    const { client, seen } = fakeClient();
    const ac = new AbortController();
    await collect(anthropicChatModel(client).stream({ ...call, signal: ac.signal }));
    expect(seen.options?.signal).toBe(ac.signal);
  });
});

describe('anthropicChatModel when a call is stopped part way', () => {
  const START_USAGE = {
    input_tokens: 1000,
    output_tokens: 1,
    cache_read_input_tokens: 2000,
    cache_creation_input_tokens: 300,
  };
  const START = { type: 'message_start', message: { ...FINAL, content: [], usage: START_USAGE } };
  const think = (thinking: string) => ({
    type: 'content_block_delta',
    index: 0,
    delta: { type: 'thinking_delta', thinking },
  });
  const write = (text: string) => ({
    type: 'content_block_delta',
    index: 1,
    delta: { type: 'text_delta', text },
  });

  /** A client whose stream yields `events`, then fails as the SDK does when the signal aborts. */
  function stoppedClient(events: readonly object[], stop: AbortController): Anthropic {
    const failure = Object.assign(new Error('Request was aborted.'), { name: 'APIUserAbortError' });
    return {
      beta: {
        messages: {
          stream: () => ({
            async *[Symbol.asyncIterator]() {
              for (const e of events) yield e;
              stop.abort();
              throw failure;
            },
            finalMessage: () => Promise.reject(failure),
          }),
        },
      },
    } as unknown as Anthropic;
  }

  async function failure(events: readonly object[], stop: AbortController): Promise<unknown> {
    try {
      await collect(
        anthropicChatModel(stoppedClient(events, stop)).stream({ ...call, signal: stop.signal }),
      );
    } catch (error) {
      return error;
    }
    throw new Error('expected the stream to fail');
  }

  it('throws the usage so far: the input of message_start and the output streamed', async () => {
    const stop = new AbortController();
    const error = await failure([START, think('Plan'), write('Chang')], stop);
    expect(error).toBeInstanceOf(StoppedCallError);
    // Each output token is at least one byte: "Plan" + "Chang" is 9 bytes, above the 1 reported.
    expect((error as StoppedCallError).partial).toEqual({
      model: ANSWERED,
      usage: { ...START_USAGE, output_tokens: 9 },
    });
  });

  it('uses the output count the API reported when it is higher', async () => {
    const stop = new AbortController();
    const delta = { type: 'message_delta', delta: {}, usage: { output_tokens: 700 } };
    const error = await failure([START, write('Hi'), delta], stop);
    expect((error as StoppedCallError).partial.usage.output_tokens).toBe(700);
  });

  it('rethrows the stop itself when no usage is known yet (stopped before message_start)', async () => {
    const stop = new AbortController();
    const error = await failure([], stop);
    expect(error).not.toBeInstanceOf(StoppedCallError);
    expect((error as Error).name).toBe('APIUserAbortError');
  });

  it('rethrows a failure that is not a stop unchanged, even after message_start', async () => {
    const broken = new Error('connection reset');
    const client = {
      beta: {
        messages: {
          stream: () => ({
            async *[Symbol.asyncIterator]() {
              yield START;
              throw broken;
            },
            finalMessage: () => Promise.reject(broken),
          }),
        },
      },
    } as unknown as Anthropic;
    await expect(collect(anthropicChatModel(client).stream(call))).rejects.toBe(broken);
  });
});

describe('chatModelFromEnv', () => {
  it('is undefined without a key', () => {
    expect(chatModelFromEnv({})).toBeUndefined();
    expect(chatModelFromEnv({ ANTHROPIC_API_KEY: '' })).toBeUndefined();
  });

  it('is the real model with a key', () => {
    expect(chatModelFromEnv({ ANTHROPIC_API_KEY: 'test-key' })).toBeDefined();
  });

  it('is the scripted e2e model when BETPROMO_E2E_FAKE_CHAT is 1', async () => {
    const model = chatModelFromEnv({ BETPROMO_E2E_FAKE_CHAT: '1', ANTHROPIC_API_KEY: 'test-key' });
    if (model === undefined) throw new Error('expected a model');
    const replies = [];
    for (let i = 0; i < 4; i += 1) replies.push(await collect(model.stream(call)));
    expect(replies).toEqual([...E2E_CHAT_SCRIPT, ...E2E_CHAT_SCRIPT]);
  });
});
