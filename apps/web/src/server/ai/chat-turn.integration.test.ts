/**
 * One AI chat turn against a real Postgres (S10g, Task 8): the scripted e2e model plays the
 * model (`BETPROMO_E2E_FAKE_CHAT=1`, never a paid call), the turn saves its change through the
 * store, settles every spend reservation and stores both messages. Without a model, or past the
 * spending limit, the rule-based chat answers.
 */
import { bundledCategoryMap, loadRuleset } from '@betpromo/compliance';
import { CHAT_MODEL, parsePromotion } from '@betpromo/domain';
import type { ChatModel, ChatStreamEvent } from '@betpromo/generation';
import { E2E_CHAT_SCRIPT, scriptedChatModel } from '@betpromo/generation';
import { inTransaction } from '@betpromo/identity';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../../worker/src/test/db.ts';
import { createBatch, loadChat, loadGeneratedPromotion } from '../../data/generation-store.ts';
import { insertOwnRule } from '../../data/own-rules.ts';
import { currentRuleset } from '../../data/ruleset.ts';
import { chatModelFromEnv } from './anthropic-chat-model.ts';
import type { ChatTurnDeps } from './chat-turn.ts';
import { runChatTurn } from './chat-turn.ts';

const NOW = new Date('2026-12-01T09:00:00.000Z');
const FAKE = { BETPROMO_E2E_FAKE_CHAT: '1' };

const OWN_35X = loadRuleset({
  internal: [
    {
      id: 'OWN-035',
      jurisdiction: 'internal',
      template: 'MAX_WAGERING',
      value: { max: 35 },
      applies_to: 'any component with a wagering requirement',
      verticals: 'all',
      severity: 'hard',
      text: 'Never above 35x.',
      document: 'Acme promotional policy v3',
      url: 'https://acme.example/policy',
      verified_on: '2026-11-27',
      verified_by: 'the customer',
      status: 'active',
    },
  ],
  categories: bundledCategoryMap(),
}).rules[0];

let client: pg.Client;
let drop: () => Promise<void>;
let connect: () => Promise<pg.Client>;

/** A session per turn, as the app takes one from the pool; `release` ends it. */
const deps = (
  env: Record<string, string | undefined>,
  model: () => ChatModel | undefined = () => chatModelFromEnv(env),
): ChatTurnDeps => ({
  connect: async () => {
    const session = await connect();
    return Object.assign(session, {
      release: () => {
        void session.end();
      },
    });
  },
  now: () => NOW,
  env,
  model,
});

async function generated(): Promise<string> {
  const ruleset = await currentRuleset(client);
  const batch = await inTransaction(client, () =>
    createBatch(
      client,
      { count: 1, verticals: ['casino'], stance: 'conservative' },
      { ruleset, today: '2026-12-01', now: NOW },
    ),
  );
  const id = batch.promotions[0]?.id;
  if (id === undefined) throw new Error('the generator produced nothing');
  return id;
}

async function turn(
  env: Record<string, string | undefined>,
  id: string,
  message: string,
  options: { signal?: AbortSignal; onEvent?: (e: ChatStreamEvent) => void } = {},
  model?: () => ChatModel | undefined,
): Promise<ChatStreamEvent[]> {
  const events: ChatStreamEvent[] = [];
  await runChatTurn(
    deps(env, model),
    id,
    message,
    (event) => {
      events.push(event);
      options.onEvent?.(event);
    },
    options.signal ?? new AbortController().signal,
  );
  return events;
}

interface CallRow {
  state: string;
  worst_case: boolean;
  cost_usd: string;
}

async function calls(): Promise<CallRow[]> {
  const { rows } = await client.query<CallRow>(
    `SELECT state, worst_case, cost_usd FROM ai_calls ORDER BY id`,
  );
  return rows;
}

async function spent(usd: number): Promise<void> {
  await client.query(
    `INSERT INTO ai_calls (feature, at, model, state, cost_usd, worst_case)
     VALUES ('generation_chat', $1, $2, 'settled', $3, false)`,
    [NOW, CHAT_MODEL, usd],
  );
}

const wagering = async (id: string): Promise<unknown> =>
  (await loadGeneratedPromotion(client, id))?.promotion.components[0]?.wagering_requirement;

beforeAll(async () => {
  ({ client, drop, connect } = await freshDatabase('betpromo_s10g_chat_turn'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '[]', now())`,
  );
  await insertOwnRule(client, OWN_35X as never, NOW);
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ('c-rival', 'rival.example', '["casino"]')`,
  );
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ('c-rival', '2026-11-30', $1, $1, true, $2)`,
    [
      '2026-11-30T02:00:00.000Z',
      JSON.stringify({ verticals: { by_vertical: { casino: 1 }, unknown: 0 } }),
    ],
  );
  const rival = parsePromotion({
    name: 'Rival welcome',
    raw_text: 'Rival welcome\nDeposit and get a 100% bonus up to 100 GBP, 10x the bonus.',
    currency: 'GBP',
    min_deposit: 10,
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'deposit', evidence: 'Deposit' },
          effect: { value: 'deposit_match', evidence: '100% bonus up to 100 GBP' },
          reward_form: { value: 'bonus', evidence: '100% bonus' },
        },
        match_percent: 100,
        max_bonus: 100,
        wagering_requirement: 10,
        wagering_applies_to: 'bonus',
      },
    ],
  });
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ('p-rival', 'c-rival', 'active', $1, $1, 'Rival welcome', 0, '[]', '[]', '[]', '[]', $2)`,
    ['2026-11-30T02:00:00.000Z', JSON.stringify(rival)],
  );
});

afterAll(async () => {
  await drop();
});

beforeEach(async () => {
  await client.query('TRUNCATE ai_calls');
});

describe('runChatTurn with the scripted model', () => {
  it('streams read … change … text … done, saves 40x and settles every call', async () => {
    const id = await generated();
    const events = await turn(FAKE, id, 'Make the wagering 40x');

    const types = events.map((e) => e.type);
    expect(events[0]).toMatchObject({ type: 'step', code: 'read', state: 'active' });
    expect(types.at(-1)).toBe('done');
    expect(types.indexOf('change')).toBeGreaterThan(0);
    expect(types.indexOf('text')).toBeGreaterThan(types.indexOf('change'));
    expect(types.indexOf('done')).toBeGreaterThan(types.indexOf('text'));
    expect(types).not.toContain('error');
    expect(types).not.toContain('notice');

    // The change event carries what was stored, with its current compliance result.
    const change = events.find((e) => e.type === 'change');
    const stored = await loadGeneratedPromotion(client, id);
    expect(change).toMatchObject({ promotion: stored?.promotion, reasons: stored?.reasons });
    expect(
      change?.type === 'change' &&
        change.report?.results.find((r) => r.rule_id === 'OWN-035')?.outcome,
    ).toBe('breach');
    expect(await wagering(id)).toBe(40);

    // The script makes two model calls: both settled, none left reserved.
    const rows = await calls();
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.state === 'settled' && !r.worst_case)).toBe(true);

    const chat = await loadChat(client, id);
    expect(chat.map((m) => [m.role, m.text, m.status])).toEqual([
      ['user', 'Make the wagering 40x', 'complete'],
      ['assistant', 'Done.', 'complete'],
    ]);
    expect(chat[1]?.patch).toEqual({
      ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }],
    });
    expect(chat[1]?.steps?.map((s) => s.code)).toEqual([
      'read',
      'think',
      'try_change',
      'saved',
      'think',
      'write',
    ]);
    expect(chat[1]?.thinking).toBe('The operator wants a lower wagering requirement.');
  });

  it('the model gets the chat before this turn as history; the new message is sent once', async () => {
    const id = await generated();
    await turn(FAKE, id, 'First message');
    const model = scriptedChatModel(E2E_CHAT_SCRIPT);
    await runChatTurn(
      deps(FAKE, () => model),
      id,
      'Second message',
      () => undefined,
      new AbortController().signal,
    );
    const sent = model.calls[0]?.messages ?? [];
    expect(sent.slice(0, -1)).toEqual([
      { role: 'user', content: 'First message' },
      { role: 'assistant', content: 'Done.' },
    ]);
    const last = JSON.stringify(sent.at(-1));
    expect(last.split('Second message')).toHaveLength(2);
    // The workspace rules in the system prompt are the rules in play.
    expect(model.calls[0]?.system.map((b) => b.text).join('\n')).toContain('OWN-035');
    const chat = await loadChat(client, id);
    expect(chat.map((m) => m.text)).toEqual(['First message', 'Done.', 'Second message', 'Done.']);
  });

  it('near the limit it says so first, and stores the notice with the reply', async () => {
    const id = await generated();
    await spent(4.5);
    const events = await turn(FAKE, id, 'Make the wagering 40x');
    expect(events.filter((e) => e.type === 'notice')).toEqual([
      { type: 'notice', kind: 'limit_near', detail: 'day' },
    ]);
    const chat = await loadChat(client, id);
    expect(chat[1]?.notices).toEqual([{ kind: 'limit_near', detail: 'day' }]);
  });

  it('near the month limit it names the month, not today', async () => {
    const id = await generated();
    // A day limit far above the spend: only the month limit ($50) is near.
    await spent(40);
    const events = await turn({ ...FAKE, BETPROMO_CHAT_DAY_USD: '500' }, id, 'Why 40x?');
    expect(events.filter((e) => e.type === 'notice')).toEqual([
      { type: 'notice', kind: 'limit_near', detail: 'month' },
    ]);
  });

  it('an emit that throws never breaks the turn', async () => {
    const id = await generated();
    await runChatTurn(
      deps(FAKE),
      id,
      'Make the wagering 40x',
      () => {
        throw new Error('the browser went away');
      },
      new AbortController().signal,
    );
    const chat = await loadChat(client, id);
    expect(chat[1]).toMatchObject({ role: 'assistant', status: 'complete', text: 'Done.' });
  });

  it('a stop mid-stream stores the reply as stopped and leaves no call reserved', async () => {
    const id = await generated();
    const ac = new AbortController();
    const events = await turn(FAKE, id, 'Make the wagering 40x', {
      signal: ac.signal,
      onEvent: (e) => {
        if (e.type === 'thinking') ac.abort();
      },
    });
    expect(events.at(-1)).toEqual({ type: 'done' });
    expect(events.map((e) => e.type)).not.toContain('error');
    const rows = await calls();
    expect(rows).toHaveLength(1);
    // Aborted during the reply: no usage came back, so it counts its worst case.
    expect(rows[0]).toMatchObject({ state: 'settled', worst_case: true });
    expect(rows.some((r) => r.state === 'reserved')).toBe(false);
    const chat = await loadChat(client, id);
    expect(chat.map((m) => [m.role, m.status])).toEqual([
      ['user', 'complete'],
      ['assistant', 'stopped'],
    ]);
    expect(await wagering(id)).not.toBe(40);
  });
});

describe('runChatTurn when something breaks', () => {
  it('a model that fails on first use (not a stop): the reply is stored failed, nothing reserved', async () => {
    const id = await generated();
    const broken: ChatModel = {
      // eslint-disable-next-line require-yield
      async *stream() {
        throw new Error('connection reset');
      },
    };
    const events = await turn(FAKE, id, 'Make the wagering 40x', {}, () => broken);
    expect(events.filter((e) => e.type === 'error')).toEqual([{ type: 'error', code: 'failed' }]);
    expect(events.at(-1)).toEqual({ type: 'done' });
    const rows = await calls();
    expect(rows).toEqual([{ state: 'settled', worst_case: true, cost_usd: expect.any(String) }]);
    const chat = await loadChat(client, id);
    expect(chat.map((m) => [m.role, m.status])).toEqual([
      ['user', 'complete'],
      ['assistant', 'failed'],
    ]);
  });

  it('a store error after the message was stored: a failed reply is stored, error then done', async () => {
    const id = await generated();
    const events: ChatStreamEvent[] = [];
    let failedOnce = false;
    await runChatTurn(
      {
        ...deps(FAKE),
        connect: async () => {
          const session = await connect();
          const query = session.query.bind(session) as (...args: unknown[]) => unknown;
          // The first stored reply fails as a database error would; the retry succeeds.
          session.query = ((...args: unknown[]) => {
            const sql = args[0];
            if (
              !failedOnce &&
              typeof sql === 'string' &&
              sql.includes('INSERT INTO generation_chat_messages') &&
              sql.includes("'assistant'")
            ) {
              failedOnce = true;
              return Promise.reject(new Error('database went away'));
            }
            return query(...args);
          }) as typeof session.query;
          return Object.assign(session, {
            release: () => {
              void session.end();
            },
          });
        },
      },
      id,
      'Make the wagering 40x',
      (e) => events.push(e),
      new AbortController().signal,
    );
    expect(failedOnce).toBe(true);
    expect(events.slice(-2)).toEqual([{ type: 'error', code: 'failed' }, { type: 'done' }]);
    const chat = await loadChat(client, id);
    expect(chat.map((m) => [m.role, m.text, m.status])).toEqual([
      ['user', 'Make the wagering 40x', 'complete'],
      ['assistant', '', 'failed'],
    ]);
    expect((await calls()).some((r) => r.state === 'reserved')).toBe(false);
  });
});

describe('runChatTurn without the AI: the rule-based chat answers', () => {
  it('with no model it says simple mode and gives the rule-based reply and change', async () => {
    const id = await generated();
    const events = await turn({}, id, 'Make the wagering 40x');
    expect(events.map((e) => e.type)).toEqual(['notice', 'text', 'change', 'done']);
    expect(events[0]).toEqual({ type: 'notice', kind: 'simple_mode' });
    const chat = await loadChat(client, id);
    expect(events[1]).toEqual({ type: 'text', delta: chat[1]?.text });
    expect(chat[1]?.patch).toEqual({
      ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }],
    });
    expect(await wagering(id)).toBe(40);
    expect(await calls()).toEqual([]);
    // Stored with the reply, so a reload says it again.
    expect(chat[1]?.notices).toEqual([{ kind: 'simple_mode' }]);
  });

  it('past the day limit it says the limit is reached and makes no call', async () => {
    const id = await generated();
    await spent(5);
    const events = await turn(FAKE, id, 'Why this wagering?');
    expect(events.map((e) => e.type)).toEqual(['notice', 'text', 'done']);
    expect(events[0]).toEqual({ type: 'notice', kind: 'limit_reached', detail: 'day' });
    expect(await calls()).toHaveLength(1);
    const chat = await loadChat(client, id);
    expect(chat.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(chat[1]?.notices).toEqual([{ kind: 'limit_reached', detail: 'day' }]);
  });

  it('past the month limit it says the month limit is reached, not today', async () => {
    const id = await generated();
    await spent(50);
    const events = await turn({ ...FAKE, BETPROMO_CHAT_DAY_USD: '500' }, id, 'Why this wagering?');
    expect(events[0]).toEqual({ type: 'notice', kind: 'limit_reached', detail: 'month' });
    const chat = await loadChat(client, id);
    expect(chat.at(-1)?.notices).toEqual([{ kind: 'limit_reached', detail: 'month' }]);
  });

  it('the limit reached between two calls of one turn: the AI answer stops and says so', async () => {
    const id = await generated();
    const script = scriptedChatModel(E2E_CHAT_SCRIPT);
    let n = 0;
    // Another tab spends the rest of the day while the first call answers.
    const model: ChatModel = {
      async *stream(call) {
        n += 1;
        for await (const event of script.stream(call)) {
          if (n === 1 && event.type === 'end') await spent(5);
          yield event;
        }
      },
    };
    const events = await turn(FAKE, id, 'Make the wagering 40x', {}, () => model);
    expect(n).toBe(1);
    expect(events.filter((e) => e.type === 'notice')).toEqual([
      { type: 'notice', kind: 'limit_stopped' },
    ]);
    const chat = await loadChat(client, id);
    expect(chat.at(-1)?.notices).toEqual([{ kind: 'limit_stopped' }]);
  });
});
