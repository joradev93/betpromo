/**
 * One line chat turn against a real Postgres (S10h spec §2 goals 5–7, §7.2): a scripted model plays
 * the model (never a paid call); the turn stores both messages per line, reserves and settles its
 * spend by the line, and may create the line's draft. Without a model, or past the limit, the
 * simple chat answers and says why.
 */
import { CHAT_MODEL, parsePromotion } from '@betpromo/domain';
import type { ChatModel, ChatStreamEvent, ModelEvent, ScriptedReply } from '@betpromo/generation';
import { scriptedChatModel } from '@betpromo/generation';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../../worker/src/test/db.ts';
import { loadLineChat } from '../../data/line-chat-store.ts';
import type { LineKey } from '../../data/line-view.ts';
import type { ChatTurnDeps } from './chat-turn.ts';
import { runLineChatTurn } from './line-chat-turn.ts';

const NOW = new Date('2026-12-02T09:00:00.000Z');
const GAP: LineKey = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' };
const OTHER: LineKey = { vertical: 'casino', row: 'signup_reward', form: 'cash' };
const USAGE = { input_tokens: 10, output_tokens: 5 };

const text = (t: string): ScriptedReply => [
  { type: 'text', delta: t },
  {
    type: 'end',
    stop: 'end_turn',
    content: [{ type: 'text', text: t }],
    toolUses: [],
    usage: USAGE,
    model: 'scripted',
  },
];
const createTurn: ScriptedReply = [
  {
    type: 'end',
    stop: 'tool_use',
    content: [],
    toolUses: [
      {
        id: 't1',
        name: 'create_draft',
        input: {
          // No promotion of the operator is on the line: the base is the competitor's.
          base: 'competitor:p-welcome',
          patch: { ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 20 }] },
          summary: 'Wagering 20x',
        },
      },
    ],
    usage: USAGE,
    model: 'scripted',
  } as ModelEvent,
];

let client: pg.Client;
let drop: () => Promise<void>;
let connect: () => Promise<pg.Client>;

const deps = (
  model: () => ChatModel | undefined,
  env: Record<string, string | undefined> = {},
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

async function turn(key: LineKey, message: string, d: ChatTurnDeps): Promise<ChatStreamEvent[]> {
  const events: ChatStreamEvent[] = [];
  await runLineChatTurn(d, key, message, (e) => events.push(e), new AbortController().signal);
  return events;
}

beforeAll(async () => {
  ({ client, drop, connect } = await freshDatabase('betpromo_s10h_line_chat_turn'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '[]', now())`,
  );
  await client.query(
    `INSERT INTO scan_targets (competitor_id, domain, active_verticals)
     VALUES ('c-rival', 'rival.example', '["casino"]')`,
  );
  await client.query(
    `INSERT INTO scan_runs (competitor_id, night, started_at, finished_at, complete, report)
     VALUES ('c-rival', '2026-12-01', $1, $1, true, $2)`,
    [
      '2026-12-01T02:00:00.000Z',
      JSON.stringify({ verticals: { by_vertical: { casino: 1 }, unknown: 0 } }),
    ],
  );
  await client.query(
    `INSERT INTO competitor_promotions (id, competitor_id, status, first_seen, last_seen, name,
       position, anchors, known_fingerprints, known_names, rejected_matches, promotion)
     VALUES ('p-welcome', 'c-rival', 'active', now(), now(), 'Rival welcome', 0, '[]', '[]', '[]',
       '[]', $1)`,
    [
      JSON.stringify(
        parsePromotion({
          name: 'Rival welcome',
          raw_text: 'Rival welcome\nDeposit and get a bonus with 30x wagering.',
          currency: 'GBP',
          components: [
            {
              vertical: 'casino',
              logic: {
                attaches_to: { value: 'deposit', evidence: 'Deposit' },
                effect: { value: 'deposit_match', evidence: 'get a bonus' },
                reward_form: { value: 'bonus', evidence: 'bonus' },
              },
              match_percent: 100,
              wagering_requirement: 30,
            },
          ],
        }),
      ),
    ],
  );
});

afterAll(async () => {
  await drop();
});

describe('runLineChatTurn', () => {
  it('answers a question on a line with no draft, stores both messages, settles its spend', async () => {
    const events = await turn(
      GAP,
      'What do they offer?',
      deps(() => scriptedChatModel([text('A 100% bonus.')])),
    );
    expect(events.at(-1)).toEqual({ type: 'done' });
    const chat = await loadLineChat(client, GAP);
    expect(chat.map((m) => [m.role, m.text])).toEqual([
      ['user', 'What do they offer?'],
      ['assistant', 'A 100% bonus.'],
    ]);
    const { rows } = await client.query<{ line_key: string; state: string }>(
      `SELECT line_key, state FROM ai_calls ORDER BY id`,
    );
    expect(rows).toEqual([{ line_key: 'casino:deposit_offer:bonus', state: 'settled' }]);
  });

  it('a discussed create_draft makes the line draft and the message names it', async () => {
    const events = await turn(
      GAP,
      'Yes, make it with 20x.',
      deps(() => scriptedChatModel([createTurn, text('Created.')])),
    );
    expect(events.some((e) => e.type === 'change')).toBe(true);
    const { rows } = await client.query<{ id: string; origin: { kind: string } }>(
      `SELECT id::text AS id, origin FROM generated_promotions`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.origin.kind).toBe('chat');
    const { rows: msg } = await client.query<{ draft_id: string | null }>(
      `SELECT draft_id::text AS draft_id FROM line_chat_messages WHERE role = 'assistant' ORDER BY id DESC LIMIT 1`,
    );
    expect(msg[0]?.draft_id).toBe(rows[0]?.id);
  });

  it('with no model and no draft, the simple chat says the assistant is not available', async () => {
    const events = await turn(
      OTHER,
      'hello',
      deps(() => undefined),
    );
    expect(events).toContainEqual({ type: 'notice', kind: 'simple_mode' });
    const chat = await loadLineChat(client, OTHER);
    expect(chat.at(-1)?.text).toBe(
      'The AI assistant is not available right now. You can still read every promotion on this line.',
    );
    expect(chat.at(-1)?.notices).toEqual([{ kind: 'simple_mode' }]);
  });

  it('past the spending limit, the simple chat answers with the limit notice and no model call', async () => {
    await client.query(
      `INSERT INTO ai_calls (feature, at, model, state, cost_usd, worst_case)
       VALUES ('generation_chat', $1, $2, 'settled', 999, false)`,
      [NOW, CHAT_MODEL],
    );
    const model = scriptedChatModel([text('never')]);
    const events = await turn(
      GAP,
      'Lower it to 15x',
      deps(() => model),
    );
    expect(events).toContainEqual({ type: 'notice', kind: 'limit_reached', detail: 'month' });
    expect(model.calls).toHaveLength(0);
  });
});
