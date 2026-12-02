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

/** How many scripted turns one e2e model can answer. */
const E2E_TURNS = 10;

/** The change the e2e create script makes to the base: the discussed change of the e2e test. */
const E2E_CREATE_PATCH = {
  ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 20 }],
};

/** A tool call then "Done.", as the e2e scripts reply. */
function toolTurn(name: string, input: unknown): readonly ScriptedReply[] {
  const use = { id: 'e2e_tool_1', name, input };
  const tail = E2E_CHAT_SCRIPT[1];
  return [
    [
      {
        type: 'end',
        stop: 'tool_use',
        content: [{ type: 'tool_use', ...use }],
        toolUses: [use],
        usage: { input_tokens: 0, output_tokens: 0 },
        model: CHAT_MODEL,
      },
    ],
    ...(tail === undefined ? [] : [tail]),
  ];
}

/** The text of the turn's operator message and the facts before it, from the last user message. */
function turnText(call: ModelCall): string {
  const last = call.messages.at(-1);
  return typeof last?.content === 'string' ? last.content : '';
}

/**
 * The e2e servers' model (S10h; `BETPROMO_E2E_FAKE_CHAT=1`): a message that asks to create the
 * draft plays `create_draft` from the operator's first promotion on the line, else the first
 * competitor's (its ref read from the turn's facts), with wagering set to 20x; any other message
 * plays `E2E_CHAT_SCRIPT`. A new model per turn, as the route makes one; never a network call.
 */
export function e2eChatModel(): ChatModel & { readonly calls: readonly ModelCall[] } {
  let inner: (ChatModel & { readonly calls: readonly ModelCall[] }) | undefined;
  const calls: ModelCall[] = [];
  return {
    calls,
    stream(call: ModelCall): AsyncIterable<ModelEvent> {
      calls.push(call);
      if (inner === undefined) {
        const text = turnText(call);
        const operator =
          /<operator_message>\n([\s\S]*)\n<\/operator_message>/.exec(text)?.[1] ?? '';
        const own = /"ref":"(own:[^"]+)"/.exec(text)?.[1];
        const rival = /"ref":"(competitor:[^"]+)"/.exec(text)?.[1];
        const base = own ?? rival;
        const script =
          /create the draft/i.test(operator) && base !== undefined
            ? toolTurn('create_draft', {
                base,
                patch: E2E_CREATE_PATCH,
                summary: 'Wagering 20x.',
              })
            : E2E_CHAT_SCRIPT;
        // Several turns' worth, as one model may answer more than one turn in a test.
        inner = scriptedChatModel(Array.from({ length: E2E_TURNS }, () => script).flat());
      }
      return inner.stream(call);
    },
  };
}
