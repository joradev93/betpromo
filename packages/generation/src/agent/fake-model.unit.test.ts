import { CHAT_MODEL } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { E2E_CHAT_SCRIPT, e2eChatModel, scriptedChatModel } from './fake-model.ts';
import type { ChatModel, ModelCall, ModelEvent } from './model.ts';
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

describe('e2eChatModel (S10h)', () => {
  const call = (operator: string, context = ''): ModelCall => ({
    system: [],
    tools: [],
    messages: [
      { role: 'user', content: `${context}\n<operator_message>\n${operator}\n</operator_message>` },
    ],
  });

  async function first(model: ChatModel, c: ModelCall): Promise<ModelEvent[]> {
    const out: ModelEvent[] = [];
    for await (const e of model.stream(c)) out.push(e);
    return out;
  }

  it('plays the change script for an ordinary message', async () => {
    const events = await first(e2eChatModel(), call('make wagering 40x'));
    const end = events.at(-1);
    expect(end?.type === 'end' ? end.toolUses[0]?.name : undefined).toBe('propose_change');
  });

  it('creates the draft from your promotion on the line when asked to create it', async () => {
    const context =
      '<own_promotions>\n[{"ref":"own:o-7","name":"Ours"}]\n</own_promotions>\n<competitor_offers>\n[{"ref":"competitor:p-1"}]\n</competitor_offers>';
    const events = await first(e2eChatModel(), call('Yes, create the draft', context));
    const end = events.at(-1);
    const use = end?.type === 'end' ? end.toolUses[0] : undefined;
    expect(use?.name).toBe('create_draft');
    expect((use?.input as { base: string }).base).toBe('own:o-7');
  });

  it("uses a competitor's promotion when none of yours is on the line", async () => {
    const context =
      '<own_promotions>\n[]\n</own_promotions>\n<competitor_offers>\n[{"ref":"competitor:p-1"}]\n</competitor_offers>';
    const events = await first(e2eChatModel(), call('create the draft now', context));
    const end = events.at(-1);
    const use = end?.type === 'end' ? end.toolUses[0] : undefined;
    expect((use?.input as { base: string }).base).toBe('competitor:p-1');
  });
});
