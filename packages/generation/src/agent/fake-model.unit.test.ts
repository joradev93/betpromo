import { CHAT_MODEL } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { E2E_CHAT_SCRIPT, scriptedChatModel } from './fake-model.ts';
import type { ModelCall, ModelEvent } from './model.ts';
import { parseToolInput } from './tools.ts';

const END: ModelEvent = {
  type: 'end',
  stop: 'end_turn',
  content: [],
  toolUses: [],
  usage: { input_tokens: 0, output_tokens: 0 },
  model: 'fake',
};
const call: ModelCall = { system: [], messages: [], tools: [] };

async function collect(it: AsyncIterable<ModelEvent>): Promise<ModelEvent[]> {
  const out: ModelEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe('scriptedChatModel', () => {
  it('yields the scripted events in order and records the call', async () => {
    const model = scriptedChatModel([[{ type: 'text', delta: 'a' }, END]]);
    expect(await collect(model.stream(call))).toEqual([{ type: 'text', delta: 'a' }, END]);
    expect(model.calls).toEqual([call]);
  });

  it('throws when the script has no reply left', async () => {
    const model = scriptedChatModel([[END]]);
    await collect(model.stream(call));
    await expect(collect(model.stream(call))).rejects.toThrow('scripted model: no reply left');
  });

  it('throws an AbortError when the signal is aborted', async () => {
    const model = scriptedChatModel([[{ type: 'text', delta: 'a' }, END]]);
    const ac = new AbortController();
    ac.abort();
    await expect(collect(model.stream({ ...call, signal: ac.signal }))).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('E2E_CHAT_SCRIPT', () => {
  it('proposes one valid change to the first wagering requirement, then answers Done.', async () => {
    const [first, second] = E2E_CHAT_SCRIPT;
    const end = first?.at(-1);
    if (end?.type !== 'end') throw new Error('first reply must end with an end event');
    expect(end.stop).toBe('tool_use');
    expect(end.model).toBe(CHAT_MODEL);
    expect(end.toolUses).toHaveLength(1);
    const use = end.toolUses[0];
    expect(use?.name).toBe('propose_change');
    const parsed = parseToolInput(use?.name ?? '', use?.input);
    expect(parsed).toEqual({
      ok: true,
      value: {
        tool: 'propose_change',
        patch: { ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }] },
        summary: expect.any(String),
      },
    });
    expect(first?.[0]).toMatchObject({ type: 'thinking' });
    expect(second?.[0]).toEqual({ type: 'text', delta: 'Done.' });
    expect(second?.at(-1)).toMatchObject({ type: 'end', stop: 'end_turn' });
    const model = scriptedChatModel(E2E_CHAT_SCRIPT);
    expect(await collect(model.stream(call))).toEqual(first);
  });
});
