/** The agent loop on a scripted model: tools, commits, limits, honesty and stops (Task 6, S10g). */
import type { Ruleset } from '@betpromo/compliance';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from '@betpromo/compliance';
import { describe, expect, it, vi } from 'vitest';
import type { ComplianceContext } from '../chat.ts';
import { recordEdits } from '../chat.ts';
import { generate } from '../generate.ts';
import type { Patch } from '../patch.ts';
import { input } from '../test-support.ts';
import type { GeneratedPromotion } from '../types.ts';
import type { ChatTurnFacts } from './context.ts';
import type { ChatStreamEvent } from './events.ts';
import type { ScriptedReply } from './fake-model.ts';
import { scriptedChatModel } from './fake-model.ts';
import type { AgentHooks, AgentTurnInput, CommitResult } from './loop.ts';
import { MAX_MODEL_CALLS, streamChatTurn } from './loop.ts';
import type { ChatModel, ModelEvent } from './model.ts';
import { StoppedCallError } from './model.ts';
import type { LibraryPromotion } from './library.ts';
import { CHAT_TOOLS, tryPatch } from './tools.ts';

const ACME_INT_001 = {
  id: 'ACME-INT-001',
  jurisdiction: 'internal',
  template: 'MAX_WAGERING',
  value: { max: 35 },
  applies_to: 'any component with a wagering requirement',
  verticals: 'all',
  severity: 'hard',
  text: 'We never exceed 35x wagering.',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  verified_on: '2026-11-27',
  verified_by: 'the customer',
  status: 'active',
} as const;

const ruleset: Ruleset = loadRuleset({
  internal: [ACME_INT_001],
  categories: bundledCategoryMap(),
});
const compliance: ComplianceContext = { ruleset, jurisdictions: [], observedOn: '2026-12-01' };
const [bonus] = generate(input()) as [GeneratedPromotion];

const facts: ChatTurnFacts = {
  line: {
    vertical: bonus.origin.vertical,
    row: bonus.origin.row,
    form: bonus.origin.form,
    label: 'line',
    gap: true,
  },
  own: [],
  offers: [],
  draft: {
    promotion: bonus.promotion,
    reasons: bonus.reasons,
    origin: bonus.origin,
    report: undefined,
  },
};

const turn = (over: Partial<AgentTurnInput> = {}): AgentTurnInput => ({
  message: 'Make the wagering 40x',
  facts,
  version: 3,
  system: [{ text: 'rules', cache: false }],
  history: [],
  compliance,
  knownRuleIds: ['ACME-INT-001'],
  library: { load: () => Promise.resolve([]) },
  ...over,
});

const USAGE = { input_tokens: 10, output_tokens: 5 };
const wager = (value: number): Patch => ({
  ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value }],
});

interface Use {
  readonly id: string;
  readonly name: string;
  readonly input: unknown;
}

const toolEnd = (uses: readonly Use[], model = 'fake-model'): ModelEvent => ({
  type: 'end',
  stop: 'tool_use',
  content: uses.map((u) => ({ type: 'tool_use', ...u })),
  toolUses: uses,
  usage: USAGE,
  model,
});

const textReply = (text: string, stop: 'end_turn' | 'max_tokens' = 'end_turn'): ScriptedReply => [
  { type: 'text', delta: text },
  {
    type: 'end',
    stop,
    content: [{ type: 'text', text }],
    toolUses: [],
    usage: USAGE,
    model: 'fake-model',
  },
];

const propose = (id: string, patch: Patch): Use => ({
  id,
  name: 'propose_change',
  input: { patch, summary: 'Wagering to 40x' },
});

/** Hooks that record everything; commit applies the patch like the store would. */
function recorder(
  options: {
    readonly limitAt?: number;
    readonly commit?: (patch: Patch, expected: number) => Promise<CommitResult>;
  } = {},
) {
  const events: ChatStreamEvent[] = [];
  const after: unknown[] = [];
  let calls = 0;
  const commit = vi.fn(
    options.commit ??
      (async (patch: Patch, expected: number): Promise<CommitResult> => {
        const trial = await tryPatch(bonus.promotion, bonus.reasons, patch, compliance);
        if (!trial.ok) return { ok: false, reason: 'invalid', message: trial.message };
        return {
          ok: true,
          version: expected + 1,
          promotion: trial.promotion,
          reasons: recordEdits(bonus.reasons, patch, bonus.promotion),
          report: trial.report,
        };
      }),
  );
  const hooks: AgentHooks = {
    emit: (event) => {
      events.push(event);
    },
    beforeCall: () => {
      calls += 1;
      return Promise.resolve(
        options.limitAt !== undefined && calls >= options.limitAt ? 'limit' : 'go',
      );
    },
    afterCall: (result) => {
      after.push(result);
      return Promise.resolve();
    },
    commit,
  };
  return { events, after, commit, hooks };
}

const ofType = <T extends ChatStreamEvent['type']>(
  events: readonly ChatStreamEvent[],
  type: T,
): Extract<ChatStreamEvent, { type: T }>[] =>
  events.filter((e): e is Extract<ChatStreamEvent, { type: T }> => e.type === type);

/** The tool_result blocks of the last user message of a call. */
function toolResults(messages: readonly { role: string; content: unknown }[]): unknown[] {
  const last = messages.at(-1);
  if (last?.role !== 'user' || !Array.isArray(last.content)) throw new Error('no tool results');
  return last.content as unknown[];
}

describe('streamChatTurn', () => {
  it('a propose_change that commits emits change and saved, and returns the patch', async () => {
    const model = scriptedChatModel([[toolEnd([propose('t1', wager(40))])], textReply('Done.')]);
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);

    expect(rec.commit).toHaveBeenCalledTimes(1);
    expect(rec.commit).toHaveBeenCalledWith(wager(40), 3);
    const [change] = ofType(rec.events, 'change');
    expect(change?.patch).toEqual(wager(40));
    expect(change?.promotion.components[0]?.wagering_requirement).toBe(40);
    expect(result.patch).toEqual(wager(40));
    expect(result.status).toBe('complete');
    expect(result.text).toBe('Done.');
    expect(result.model).toBe('fake-model');
    // The second call opens `think` before its first delta, even with no thinking in the reply.
    expect(result.steps.map((s) => s.code)).toEqual([
      'read',
      'try_change',
      'saved',
      'think',
      'write',
    ]);
    expect(result.steps[1]).toEqual({ code: 'try_change', detail: '0.wagering_requirement' });

    const steps = ofType(rec.events, 'step');
    for (const id of new Set(steps.map((s) => s.id))) {
      expect(steps.filter((s) => s.id === id).map((s) => s.state)).toEqual(['active', 'done']);
    }
    const second = model.calls[1];
    if (second === undefined) throw new Error('expected a second call');
    const [res] = toolResults(second.messages) as { content: string; is_error?: boolean }[];
    expect(res).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
    expect(res?.is_error).toBeUndefined();
    expect(res?.content).toMatch(/^Applied\./);
    expect(res?.content).toMatch(/ACME-INT-001/);
    expect(rec.after).toEqual([
      { usage: USAGE, model: 'fake-model' },
      { usage: USAGE, model: 'fake-model' },
    ]);
  });

  it('a second propose_change in the same turn applies to the saved state', async () => {
    const spins: Patch = {
      ops: [{ op: 'set', at: 'promotion', field: 'new_customers_only', value: true }],
    };
    const model = scriptedChatModel([
      [toolEnd([propose('t1', wager(30)), propose('t2', spins)])],
      textReply('Both done.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(rec.commit.mock.calls.map((c) => c[1])).toEqual([3, 4]);
    expect(result.patch).toEqual({ ops: [...wager(30).ops, ...spins.ops] });
    expect(toolResults(model.calls[1]?.messages ?? [])).toHaveLength(2);
  });

  it('an invalid patch is refused to the model and commit is never called', async () => {
    const bad = {
      patch: { ops: [{ op: 'set', at: 0, field: 'name', value: 'Free' }] },
      summary: 'x',
    };
    const missing: Patch = { ops: [{ op: 'set', at: 9, field: 'spins_count', value: 5 }] };
    const model = scriptedChatModel([
      [toolEnd([{ id: 't1', name: 'propose_change', input: bad }, propose('t2', missing)])],
      textReply('I cannot do that.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(rec.commit).not.toHaveBeenCalled();
    expect(ofType(rec.events, 'change')).toEqual([]);
    expect(result.patch).toBeUndefined();
    expect(toolResults(model.calls[1]?.messages ?? [])).toEqual([
      {
        type: 'tool_result',
        tool_use_id: 't1',
        content: 'Name cannot be changed in chat.',
        is_error: true,
      },
      {
        type: 'tool_result',
        tool_use_id: 't2',
        content: 'This promotion has no part 10.',
        is_error: true,
      },
    ]);
    expect(result.steps.map((s) => s.code)).toEqual([
      'read',
      'refused',
      'try_change',
      'refused',
      'think',
      'write',
    ]);
  });

  it("sets eligible games only in the operator's own words (owner decision 2026-12-02)", async () => {
    const games = (names: string[]): Patch => ({
      ops: [{ op: 'set', at: 0, field: 'eligible_games', value: names }],
    });
    const model = scriptedChatModel([
      [toolEnd([propose('t1', games(['Live casino'])), propose('t2', games(['Slots']))])],
      textReply('Done.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(
      turn({ message: 'yes', history: [{ role: 'user', text: 'Make it slots only.' }] }),
      model,
      rec.hooks,
    );
    expect(rec.commit).toHaveBeenCalledTimes(1);
    expect(rec.commit).toHaveBeenCalledWith(games(['Slots']), 3);
    const [refusal] = toolResults(model.calls[1]?.messages ?? []) as {
      content: string;
      is_error?: boolean;
    }[];
    expect(refusal?.is_error).toBe(true);
    expect(refusal?.content).toContain('"Live casino"');
    expect(result.patch).toEqual(games(['Slots']));
  });

  it('ask_approval shows Apply and Cancel buttons (an approval notice) and changes nothing', async () => {
    const model = scriptedChatModel([
      [toolEnd([{ id: 't1', name: 'ask_approval', input: { question: 'Set wagering to 40x?' } }])],
      textReply('Shall I apply it?'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(rec.commit).not.toHaveBeenCalled();
    expect(result.notices).toEqual([{ kind: 'approval', detail: 'Set wagering to 40x?' }]);
    expect(ofType(rec.events, 'notice')).toEqual([
      { type: 'notice', kind: 'approval', detail: 'Set wagering to 40x?' },
    ]);
    const [res] = toolResults(model.calls[1]?.messages ?? []) as { content: string }[];
    expect(res?.content).toContain('buttons');
  });

  it('check_change never calls commit', async () => {
    const model = scriptedChatModel([
      [toolEnd([{ id: 'c1', name: 'check_change', input: { patch: wager(40) } }])],
      textReply('That would break ACME-INT-001.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(rec.commit).not.toHaveBeenCalled();
    expect(ofType(rec.events, 'change')).toEqual([]);
    expect(result.patch).toBeUndefined();
    expect(result.steps.map((s) => s.code)).toEqual(['read', 'check', 'think', 'write']);
    const [res] = toolResults(model.calls[1]?.messages ?? []) as { content: string }[];
    expect(res?.content).toMatch(/^Not applied \(check only\)\./);
    expect(res?.content).toMatch(/ACME-INT-001/);
    expect(result.notices).toEqual([]);
  });

  it('commit changed_meanwhile becomes a notice and a refused step; the model is told', async () => {
    const message = 'This promotion changed meanwhile. The change was not saved.';
    const model = scriptedChatModel([
      [toolEnd([propose('t1', wager(30)), propose('t2', wager(31))])],
      textReply('Not saved.'),
    ]);
    const rec = recorder({
      commit: () => Promise.resolve({ ok: false, reason: 'changed_meanwhile', message }),
    });
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(ofType(rec.events, 'change')).toEqual([]);
    // One notice per turn; the model is told for every refused change.
    expect(ofType(rec.events, 'notice')).toEqual([{ type: 'notice', kind: 'changed_meanwhile' }]);
    expect(result.notices).toEqual([{ kind: 'changed_meanwhile' }]);
    expect(result.steps.map((s) => s.code)).toEqual([
      'read',
      'try_change',
      'refused',
      'try_change',
      'refused',
      'think',
      'write',
    ]);
    expect(result.patch).toBeUndefined();
    expect(toolResults(model.calls[1]?.messages ?? [])).toEqual([
      { type: 'tool_result', tool_use_id: 't1', content: message, is_error: true },
      { type: 'tool_result', tool_use_id: 't2', content: message, is_error: true },
    ]);
  });

  it('stops after 6 model calls', async () => {
    const draft = (i: number): ScriptedReply => [
      toolEnd([
        {
          id: `d${String(i)}`,
          name: 'draft_text',
          input: { kind: 'copy', text: `Copy ${String(i)}` },
        },
      ]),
    ];
    const model = scriptedChatModel([1, 2, 3, 4, 5, 6, 7].map(draft));
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(MAX_MODEL_CALLS).toBe(6);
    expect(model.calls.length).toBe(6);
    expect(rec.after).toHaveLength(6);
    expect(result.status).toBe('complete');
    expect(result.drafts).toHaveLength(6);
    expect(result.notices).toEqual([{ kind: 'cut_short' }]);
    expect(ofType(rec.events, 'notice')).toEqual([{ type: 'notice', kind: 'cut_short' }]);
    for (const call of model.calls) {
      expect(call.tools).toBe(CHAT_TOOLS);
    }
  });

  it('beforeCall limit ends the turn with a limit_stopped notice and no call', async () => {
    const model = scriptedChatModel([textReply('never')]);
    const rec = recorder({ limitAt: 1 });
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(model.calls).toEqual([]);
    expect(rec.after).toEqual([]);
    expect(ofType(rec.events, 'notice')).toEqual([{ type: 'notice', kind: 'limit_stopped' }]);
    expect(result).toMatchObject({
      status: 'complete',
      text: '',
      notices: [{ kind: 'limit_stopped' }],
    });
    expect(result.model).toBeUndefined();
  });

  it('beforeCall limit on the second call keeps what was said and saved', async () => {
    const model = scriptedChatModel([
      [{ type: 'text', delta: 'Saving it.' }, toolEnd([propose('t1', wager(30))])],
      textReply('never'),
    ]);
    const rec = recorder({ limitAt: 2 });
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(model.calls).toHaveLength(1);
    expect(result).toMatchObject({ status: 'complete', text: 'Saving it.', patch: wager(30) });
    // Not "simple answers are on": this turn gave no simple answer; the AI answer stopped here.
    expect(result.notices).toEqual([{ kind: 'limit_stopped' }]);
  });

  it('a reply naming OWN-031 not in the ruleset gets an unknown_rule notice; thinking and drafts are checked too', async () => {
    const model = scriptedChatModel([
      [
        { type: 'thinking', delta: 'Maybe UKGC-BON-009 applies.' },
        toolEnd([
          { id: 'd1', name: 'draft_text', input: { kind: 'terms', text: 'See MGA-PPD-077.' } },
        ]),
      ],
      textReply('This breaks OWN-031 and ACME-INT-001, and OWN-031 again.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(result.notices).toEqual([
      { kind: 'unknown_rule', detail: 'OWN-031' },
      { kind: 'unknown_rule', detail: 'UKGC-BON-009' },
      { kind: 'unknown_rule', detail: 'MGA-PPD-077' },
    ]);
    expect(ofType(rec.events, 'notice').map((n) => n.detail)).toEqual([
      'OWN-031',
      'UKGC-BON-009',
      'MGA-PPD-077',
    ]);
    expect(result.thinking).toBe('Maybe UKGC-BON-009 applies.');
  });

  it('a rule id that is in the ruleset but was not given to the model gets the notice', async () => {
    // A UKGC-only operator: MGA-CC-003 is in the ruleset, never in the workspace rules or report.
    // OWN-005 is an own rule the operator deleted: still in the ruleset, not active, not given.
    const wide = loadRuleset({
      regulatory: bundledRegulatoryRules(),
      internal: [ACME_INT_001, { ...ACME_INT_001, id: 'OWN-005', status: 'superseded' }],
      categories: bundledCategoryMap(),
    });
    const ids = wide.rules.map((r) => r.id);
    expect(ids).toContain('MGA-CC-003');
    expect(ids).toContain('OWN-005');
    const model = scriptedChatModel([textReply('See MGA-CC-003 and OWN-005; ACME-INT-001 holds.')]);
    const result = await streamChatTurn(
      turn({ compliance: { ...compliance, ruleset: wide, jurisdictions: ['UKGC'] } }),
      model,
      recorder().hooks,
    );
    expect(result.notices).toEqual([
      { kind: 'unknown_rule', detail: 'MGA-CC-003' },
      { kind: 'unknown_rule', detail: 'OWN-005' },
    ]);
  });

  it('a rule id the model read in a tool result this turn is known', async () => {
    const model = scriptedChatModel([
      [toolEnd([{ id: 'c1', name: 'check_change', input: { patch: wager(40) } }])],
      textReply('That would break ACME-INT-001.'),
    ]);
    const result = await streamChatTurn(turn({ knownRuleIds: [] }), model, recorder().hooks);
    expect(result.notices).toEqual([]);
  });

  it('draft_text emits a draft event and writes nothing', async () => {
    const model = scriptedChatModel([
      [toolEnd([{ id: 'd1', name: 'draft_text', input: { kind: 'headline', text: 'Spin more' } }])],
      textReply('Here is a headline.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(ofType(rec.events, 'draft')).toEqual([
      { type: 'draft', kind: 'headline', text: 'Spin more' },
    ]);
    expect(result.drafts).toEqual([{ kind: 'headline', text: 'Spin more' }]);
    expect(rec.commit).not.toHaveBeenCalled();
    expect(result.patch).toBeUndefined();
    expect(result.steps).toContainEqual({ code: 'draft', detail: 'headline' });
    const [res] = toolResults(model.calls[1]?.messages ?? []) as { is_error?: boolean }[];
    expect(res?.is_error).toBeUndefined();
  });

  it('refusal ends with error refused; abort ends stopped; a thrown stream calls afterCall failed and ends failed', async () => {
    // Refusal.
    const refusal = scriptedChatModel([
      [
        {
          type: 'end',
          stop: 'refusal',
          content: [],
          toolUses: [],
          usage: USAGE,
          model: 'fake-model',
        },
      ],
    ]);
    const r1 = recorder();
    const refused = await streamChatTurn(turn(), refusal, r1.hooks);
    expect(ofType(r1.events, 'error')).toEqual([{ type: 'error', code: 'refused' }]);
    expect(refused.status).toBe('complete');
    // The stored reply says why it is empty; the stream already said it with the error.
    expect(refused.notices).toEqual([{ kind: 'refused' }]);
    expect(ofType(r1.events, 'notice')).toEqual([]);

    // max_tokens.
    const cut = scriptedChatModel([textReply('Part one', 'max_tokens')]);
    const r2 = recorder();
    const cutShort = await streamChatTurn(turn(), cut, r2.hooks);
    expect(cutShort).toMatchObject({
      status: 'complete',
      text: 'Part one',
      notices: [{ kind: 'cut_short' }],
    });
    expect(ofType(r2.events, 'error')).toEqual([]);

    // Abort during a call: the commit before it stays.
    const ac = new AbortController();
    const aborting = scriptedChatModel([
      [toolEnd([propose('t1', wager(30))])],
      [{ type: 'text', delta: 'Half an ans' }, { type: 'text', delta: 'wer' }, toolEnd([])],
    ]);
    const r3 = recorder();
    const emit = r3.hooks.emit;
    r3.hooks.emit = (event) => {
      emit(event);
      if (event.type === 'text') ac.abort();
    };
    const stopped = await streamChatTurn(turn({ signal: ac.signal }), aborting, r3.hooks);
    expect(stopped).toMatchObject({ status: 'stopped', text: 'Half an ans', patch: wager(30) });
    expect(r3.after.at(-1)).toEqual({ failed: true, error: 'aborted' });
    expect(ofType(r3.events, 'error')).toEqual([]);
    for (const call of aborting.calls) expect(call.signal).toBe(ac.signal);

    // Aborted before the turn: no call, no afterCall.
    const early = new AbortController();
    early.abort();
    const none = scriptedChatModel([textReply('never')]);
    const r4 = recorder();
    const before = await streamChatTurn(turn({ signal: early.signal }), none, r4.hooks);
    expect(before.status).toBe('stopped');
    expect(none.calls).toEqual([]);
    expect(r4.after).toEqual([]);

    // A thrown stream after a commit: the committed ops stay.
    const broken = scriptedChatModel([[toolEnd([propose('t1', wager(30))])]]);
    const r5 = recorder();
    const failed = await streamChatTurn(turn(), broken, r5.hooks);
    expect(r5.after).toEqual([
      { usage: USAGE, model: 'fake-model' },
      { failed: true, error: 'scripted model: no reply left' },
    ]);
    expect(ofType(r5.events, 'error')).toEqual([{ type: 'error', code: 'failed' }]);
    expect(failed.status).toBe('failed');
    expect(failed.patch).toEqual(wager(30));
    const steps = ofType(r5.events, 'step');
    expect(steps.filter((s) => s.state === 'active')).toHaveLength(
      steps.filter((s) => s.state === 'done').length,
    );
  });

  it('a commit that throws after an earlier commit ends failed and keeps the earlier ops', async () => {
    const model = scriptedChatModel([
      [toolEnd([propose('t1', wager(30)), propose('t2', wager(31))])],
    ]);
    let commits = 0;
    const rec = recorder({
      commit: (patch, expected) => {
        commits += 1;
        if (commits === 2) return Promise.reject(new Error('database is down'));
        return Promise.resolve({
          ok: true,
          version: expected + 1,
          promotion: bonus.promotion,
          reasons: bonus.reasons,
          report: undefined,
        });
      },
    });
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(result.status).toBe('failed');
    expect(ofType(rec.events, 'error')).toEqual([{ type: 'error', code: 'failed' }]);
    expect(result.patch).toEqual(wager(30));
    expect(rec.after).toEqual([{ usage: USAGE, model: 'fake-model' }]);
    const steps = ofType(rec.events, 'step');
    expect(steps.filter((s) => s.state === 'active')).toHaveLength(
      steps.filter((s) => s.state === 'done').length,
    );
  });

  it('the try step stays active until the store has answered', async () => {
    const model = scriptedChatModel([[toolEnd([propose('t1', wager(30))])], textReply('Saved.')]);
    let atCommit: ChatStreamEvent | undefined;
    const rec = recorder({
      commit: (_patch, expected) => {
        atCommit = rec.events.at(-1);
        return Promise.resolve({
          ok: true,
          version: expected + 1,
          promotion: bonus.promotion,
          reasons: bonus.reasons,
          report: undefined,
        });
      },
    });
    await streamChatTurn(turn(), model, rec.hooks);
    expect(atCommit).toMatchObject({ type: 'step', code: 'try_change', state: 'active' });
  });

  it('a real model error that comes with a stop settles with its own message', async () => {
    const ac = new AbortController();
    const model: ChatModel = {
      // eslint-disable-next-line require-yield
      async *stream() {
        ac.abort();
        throw new Error('overloaded');
      },
    };
    const rec = recorder();
    const result = await streamChatTurn(turn({ signal: ac.signal }), model, rec.hooks);
    expect(rec.after).toEqual([{ failed: true, error: 'overloaded' }]);
    expect(result.status).toBe('stopped');
    expect(ofType(rec.events, 'error')).toEqual([]);
  });

  it('an error with a numeric HTTP status settles failed with that status', async () => {
    const model: ChatModel = {
      // eslint-disable-next-line require-yield
      async *stream() {
        throw Object.assign(new Error('invalid request'), { status: 400 });
      },
    };
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(rec.after).toEqual([{ failed: true, error: 'invalid request', status: 400 }]);
    expect(result.status).toBe('failed');
  });

  it('an error without a numeric status settles failed without one', async () => {
    const model: ChatModel = {
      // eslint-disable-next-line require-yield
      async *stream() {
        throw Object.assign(new Error('socket hang up'), { status: 'nope' });
      },
    };
    const rec = recorder();
    await streamChatTurn(turn(), model, rec.hooks);
    expect(rec.after).toEqual([{ failed: true, error: 'socket hang up' }]);
  });

  it('the usage object reaches afterCall unchanged, iterations included', async () => {
    const usage = {
      input_tokens: 10,
      output_tokens: 5,
      iterations: [
        {
          model: 'fake-model',
          input_tokens: 10,
          output_tokens: 5,
          cache_read_input_tokens: 0,
          cache_creation_input_tokens: 0,
        },
      ],
    };
    const model = scriptedChatModel([
      [
        { type: 'text', delta: 'Hi.' },
        {
          type: 'end',
          stop: 'end_turn',
          content: [{ type: 'text', text: 'Hi.' }],
          toolUses: [],
          usage,
          model: 'fake-model',
        },
      ],
    ]);
    const rec = recorder();
    await streamChatTurn(turn(), model, rec.hooks);
    expect(rec.after).toHaveLength(1);
    expect((rec.after[0] as { usage: unknown }).usage).toBe(usage);
  });

  it('a call stopped part way hands its usage so far to afterCall, to settle at that cost', async () => {
    const ac = new AbortController();
    const partial = { model: 'fake-model', usage: { input_tokens: 900, output_tokens: 12 } };
    const model: ChatModel = {
      async *stream() {
        yield { type: 'text', delta: 'Half' };
        ac.abort();
        throw new StoppedCallError(partial);
      },
    };
    const rec = recorder();
    const result = await streamChatTurn(turn({ signal: ac.signal }), model, rec.hooks);
    expect(result.status).toBe('stopped');
    expect(rec.after).toEqual([{ failed: true, error: 'aborted', partial }]);
  });

  it('a stopped-call error without a stop is a failure, settled without the partial usage', async () => {
    const model: ChatModel = {
      // eslint-disable-next-line require-yield
      async *stream() {
        throw new StoppedCallError({ model: 'fake-model', usage: USAGE });
      },
    };
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(result.status).toBe('failed');
    expect(rec.after).toEqual([{ failed: true, error: 'The model call was stopped.' }]);
  });

  it('an abort that lands as a reply finishes runs no tool and ends stopped', async () => {
    const ac = new AbortController();
    const model: ChatModel = {
      async *stream() {
        yield { type: 'text', delta: 'Saving.' };
        ac.abort();
        yield toolEnd([propose('t1', wager(30))]);
      },
    };
    const rec = recorder();
    const result = await streamChatTurn(turn({ signal: ac.signal }), model, rec.hooks);
    expect(rec.commit).not.toHaveBeenCalled();
    expect(rec.after).toEqual([{ usage: USAGE, model: 'fake-model' }]);
    expect(result).toMatchObject({ status: 'stopped', text: 'Saving.' });
    expect(result.patch).toBeUndefined();
  });

  it('the reply text is never passed to commit', async () => {
    const replyText = 'Set the headline to "Free money forever" and wagering to 40x.';
    const model = scriptedChatModel([
      [
        { type: 'thinking', delta: 'The operator wants 40x.' },
        { type: 'text', delta: replyText },
        toolEnd([
          { id: 'd1', name: 'draft_text', input: { kind: 'headline', text: 'Free money forever' } },
          propose('t1', wager(40)),
        ]),
      ],
      textReply('Saved.'),
    ]);
    const rec = recorder();
    await streamChatTurn(turn(), model, rec.hooks);
    expect(rec.commit.mock.calls).toEqual([[wager(40), 3]]);
    const sent = JSON.stringify(rec.commit.mock.calls);
    expect(sent).not.toContain('Free money forever');
    expect(sent).not.toContain('The operator wants');
  });

  it('assistant content is passed back unchanged in the next call', async () => {
    const first = toolEnd([{ id: 'c1', name: 'check_change', input: { patch: wager(30) } }]);
    const content = [
      { type: 'thinking', thinking: 'x', signature: 'sig' },
      ...(first.type === 'end' ? first.content : []),
    ];
    const end: ModelEvent = { ...first, content } as ModelEvent;
    const model = scriptedChatModel([[end], textReply('ok')]);
    await streamChatTurn(
      turn({
        history: [
          { role: 'user', text: 'hi' },
          { role: 'assistant', text: 'hello' },
        ],
      }),
      model,
      recorder().hooks,
    );
    const [one, two] = model.calls;
    if (one === undefined || two === undefined) throw new Error('expected two calls');
    expect(two.messages.slice(0, one.messages.length)).toEqual(one.messages);
    const assistant = two.messages[one.messages.length];
    expect(assistant?.role).toBe('assistant');
    expect(assistant?.content).toBe(content);
    expect(JSON.stringify(assistant?.content)).toBe(JSON.stringify(content));
    expect(one.system).toEqual([{ text: 'rules', cache: false }]);
  });

  it('text from a later call is set off from earlier text by a blank line', async () => {
    const model = scriptedChatModel([
      [
        { type: 'text', delta: 'Checking.' },
        toolEnd([{ id: 'c1', name: 'check_change', input: { patch: wager(30) } }]),
      ],
      textReply('Fine.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(turn(), model, rec.hooks);
    expect(result.text).toBe('Checking.\n\nFine.');
    expect(
      ofType(rec.events, 'text')
        .map((e) => e.delta)
        .join(''),
    ).toBe(result.text);
  });
});

describe("streamChatTurn: looking up the operator's other promotions (spec §3a)", () => {
  const ownOffer: LibraryPromotion = {
    ref: 'own:p-1',
    source: 'own_website',
    where: 'https://acme.example/promos',
    promotion: bonus.promotion,
  };

  it('list then get: reads the library once, returns the summary then the whole promotion', async () => {
    const load = vi.fn(() => Promise.resolve([ownOffer]));
    const model = scriptedChatModel([
      [toolEnd([{ id: 'l1', name: 'list_promotions', input: { source: 'all' } }])],
      [toolEnd([{ id: 'g1', name: 'get_promotion', input: { ref: 'own:p-1' } }])],
      textReply('You have one similar offer.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(turn({ library: { load } }), model, rec.hooks);

    expect(load).toHaveBeenCalledTimes(1);
    const [listed] = toolResults(model.calls[1]?.messages ?? []) as { content: string }[];
    expect(listed?.content).toContain('"ref":"own:p-1"');
    expect(listed?.content).not.toContain('raw_text');
    const [read] = toolResults(model.calls[2]?.messages ?? []) as { content: string }[];
    expect(read?.content).toContain('"raw_text"');
    expect(rec.commit).not.toHaveBeenCalled();
    expect(ofType(rec.events, 'change')).toEqual([]);
    expect(result.patch).toBeUndefined();
    expect(result.steps.filter((st) => st.code === 'look_up')).toEqual([
      { code: 'look_up' },
      { code: 'look_up', detail: bonus.promotion.name },
    ]);
  });

  it('an unknown ref is refused in plain words, and the turn goes on', async () => {
    const model = scriptedChatModel([
      [toolEnd([{ id: 'g1', name: 'get_promotion', input: { ref: 'own:nope' } }])],
      textReply('I could not find it.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(
      turn({ library: { load: () => Promise.resolve([ownOffer]) } }),
      model,
      rec.hooks,
    );
    const [refusedResult] = toolResults(model.calls[1]?.messages ?? []) as {
      content: string;
      is_error?: boolean;
    }[];
    expect(refusedResult?.is_error).toBe(true);
    expect(refusedResult?.content).toContain('own:nope');
    expect(result.status).toBe('complete');
  });

  it('a library that fails to load tells the model, and the turn does not fail', async () => {
    const model = scriptedChatModel([
      [toolEnd([{ id: 'l1', name: 'list_promotions', input: { source: 'own' } }])],
      textReply('I could not read your promotions.'),
    ]);
    const rec = recorder();
    const result = await streamChatTurn(
      turn({ library: { load: () => Promise.reject(new Error('db down')) } }),
      model,
      rec.hooks,
    );
    const [failed] = toolResults(model.calls[1]?.messages ?? []) as {
      content: string;
      is_error?: boolean;
    }[];
    expect(failed?.is_error).toBe(true);
    expect(failed?.content).not.toContain('db down');
    expect(result.status).toBe('complete');
    expect(result.steps.at(-1)).toEqual({ code: 'write' });
  });
});

describe('streamChatTurn on a line with no draft (S10h)', () => {
  const noDraft: ChatTurnFacts = {
    line: {
      vertical: 'casino',
      row: 'deposit_offer',
      form: 'bonus',
      label: 'Deposit offer · bonus',
      gap: true,
    },
    own: [],
    offers: [],
  };
  const lineTurn = (over: Partial<AgentTurnInput> = {}): AgentTurnInput => {
    const full: Record<string, unknown> = { ...turn({ facts: noDraft, ...over }) };
    delete full['version'];
    return full as unknown as AgentTurnInput;
  };
  const create = (id: string, patch: Patch, base = 'generator'): Use => ({
    id,
    name: 'create_draft',
    input: { base, patch, summary: 'A draft with 20x wagering' },
  });

  it('refuses propose_change and check_change: the line has no draft yet', async () => {
    const model = scriptedChatModel([
      [
        toolEnd([
          propose('t1', wager(40)),
          { id: 't2', name: 'check_change', input: { patch: wager(40) } },
        ]),
      ],
      textReply('No draft.'),
    ]);
    const rec = recorder();
    await streamChatTurn(lineTurn(), model, rec.hooks);
    expect(rec.commit).not.toHaveBeenCalled();
    const second = model.calls[1];
    if (second === undefined) throw new Error('expected a second call');
    const results = toolResults(second.messages) as { content: string; is_error?: boolean }[];
    expect(results.map((r) => r.is_error)).toEqual([true, true]);
    expect(results[0]?.content).toBe('This line has no draft yet.');
  });

  it('refuses create_draft with no change: nothing discussed, nothing created', async () => {
    const model = scriptedChatModel([
      [toolEnd([create('t1', { ops: [] })])],
      textReply('What should change?'),
    ]);
    const rec = recorder();
    const createHook = vi.fn();
    await streamChatTurn(lineTurn(), model, { ...rec.hooks, create: createHook });
    expect(createHook).not.toHaveBeenCalled();
    const second = model.calls[1];
    if (second === undefined) throw new Error('expected a second call');
    const [res] = toolResults(second.messages) as { is_error?: boolean }[];
    expect(res?.is_error).toBe(true);
  });

  it('a create_draft the store accepts emits change, and later changes edit that draft', async () => {
    const model = scriptedChatModel([
      [toolEnd([create('t1', wager(20))])],
      [toolEnd([propose('t2', wager(25))])],
      textReply('Created, then changed.'),
    ]);
    const rec = recorder();
    const createHook = vi.fn(async (): Promise<CommitResult> => ({
      ok: true,
      version: 0,
      promotion: bonus.promotion,
      reasons: bonus.reasons,
      report: undefined,
    }));
    const result = await streamChatTurn(lineTurn(), model, { ...rec.hooks, create: createHook });
    expect(createHook).toHaveBeenCalledWith({ base: 'generator', patch: wager(20) });
    expect(ofType(rec.events, 'change')).toHaveLength(2);
    expect(rec.commit).toHaveBeenCalledWith(wager(25), 0);
    expect(result.created).toBe(true);
  });

  it('refuses a second create_draft once the line has a draft', async () => {
    const model = scriptedChatModel([
      [toolEnd([create('t1', wager(20))])],
      textReply('Already one.'),
    ]);
    const rec = recorder();
    const createHook = vi.fn();
    await streamChatTurn(turn(), model, { ...rec.hooks, create: createHook });
    expect(createHook).not.toHaveBeenCalled();
  });
});

describe('create_draft tells the model what was stored (final review)', () => {
  it('reports the stored values, not the asked ones, and the compliance re-check', async () => {
    const noDraft: ChatTurnFacts = { ...facts, draft: undefined } as unknown as ChatTurnFacts;
    const asked: Patch = wager(20);
    // The operator's limits held it at 35x: the stored draft says 35x.
    const stored = await tryPatch(bonus.promotion, bonus.reasons, wager(35), compliance);
    if (!stored.ok) throw new Error(stored.message);
    const model = scriptedChatModel([
      [
        toolEnd([
          {
            id: 't1',
            name: 'create_draft',
            input: { base: 'generator', patch: asked, summary: '20x' },
          },
        ]),
      ],
      textReply('Created.'),
    ]);
    const rec = recorder();
    const full: Record<string, unknown> = { ...turn({ facts: noDraft }) };
    delete full['version'];
    await streamChatTurn(full as unknown as AgentTurnInput, model, {
      ...rec.hooks,
      create: () =>
        Promise.resolve({
          ok: true,
          version: 0,
          promotion: stored.promotion,
          reasons: bonus.reasons,
          report: stored.report,
        }),
    });
    const second = model.calls[1];
    if (second === undefined) throw new Error('expected a second call');
    const [res] = toolResults(second.messages) as { content: string }[];
    expect(res?.content).toContain('Wagering requirement 35x');
    expect(res?.content).toContain('Compliance re-checked');
  });
});
