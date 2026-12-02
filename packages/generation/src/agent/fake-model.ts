import { CHAT_MODEL } from '@betpromo/domain';
import type { ChatModel, ModelCall, ModelEvent } from './model.ts';

/** The events of one model reply, in order. */
export type ScriptedReply = readonly ModelEvent[];

function abortError(): Error {
  const error = new Error('The operation was aborted');
  error.name = 'AbortError';
  return error;
}

/**
 * A model that plays back fixed replies, one per `stream()` call. It records every call. It never
 * touches the network. A call beyond the script throws. An aborted signal throws an `AbortError`.
 */
export function scriptedChatModel(
  replies: readonly ScriptedReply[],
): ChatModel & { readonly calls: readonly ModelCall[] } {
  const calls: ModelCall[] = [];
  let next = 0;
  return {
    calls,
    async *stream(call: ModelCall): AsyncIterable<ModelEvent> {
      calls.push(call);
      const reply = replies[next];
      next += 1;
      if (reply === undefined) throw new Error('scripted model: no reply left');
      for (const event of reply) {
        if (call.signal?.aborted) throw abortError();
        yield event;
      }
      if (call.signal?.aborted) throw abortError();
    },
  };
}

/** The one change the e2e script proposes. */
const E2E_PROPOSE_INPUT = {
  patch: { ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }] },
  summary: 'Set the wagering requirement to 40x.',
};

/**
 * The fixed script the e2e servers play instead of a real model (`BETPROMO_E2E_FAKE_CHAT=1`): it
 * thinks, proposes one change (the first component's wagering requirement to 40), then answers
 * "Done.". Two replies make one turn.
 */
export const E2E_CHAT_SCRIPT: readonly ScriptedReply[] = [
  [
    { type: 'thinking', delta: 'The operator wants a lower wagering requirement.' },
    {
      type: 'end',
      stop: 'tool_use',
      content: [
        {
          type: 'tool_use',
          id: 'e2e_tool_1',
          name: 'propose_change',
          input: E2E_PROPOSE_INPUT,
        },
      ],
      toolUses: [
        {
          id: 'e2e_tool_1',
          name: 'propose_change',
          input: E2E_PROPOSE_INPUT,
        },
      ],
      usage: { input_tokens: 0, output_tokens: 0 },
      model: CHAT_MODEL,
    },
  ],
  [
    { type: 'text', delta: 'Done.' },
    {
      type: 'end',
      stop: 'end_turn',
      content: [{ type: 'text', text: 'Done.' }],
      toolUses: [],
      usage: { input_tokens: 0, output_tokens: 0 },
      model: CHAT_MODEL,
    },
  ],
];
