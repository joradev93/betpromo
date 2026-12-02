/**
 * The line chat's storage (S10h spec §2 goal 5, §7.2): one conversation per comparison line,
 * shown whether or not the line has a draft; the chat's model calls count against the same
 * spending limits as before.
 */
import { CHAT_MODEL } from '@betpromo/domain';
import type { AgentTurnResult } from '@betpromo/generation';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { chatSpend, reserveCall } from '../server/ai/chat-budget.ts';
import {
  hasLineChat,
  loadLineChat,
  storeLineAssistantMessage,
  storeLineMessageNotices,
  storeLineUserMessage,
} from './line-chat-store.ts';
import type { LineKey } from './line-view.ts';

const NOW = new Date('2026-12-02T12:00:00.000Z');
const A: LineKey = { vertical: 'casino', row: 'signup_reward', form: 'free_spins' };
const B: LineKey = { vertical: 'casino', row: 'deposit_offer', form: 'bonus' };

const reply = (text: string): AgentTurnResult => ({
  text,
  thinking: 'thought',
  steps: [{ code: 'read' }],
  drafts: [{ kind: 'headline', text: 'Spin now' }],
  notices: [],
  status: 'complete',
  model: 'scripted',
});

function fail(): never {
  throw new Error('expected a value');
}

let client: Client;
let drop: () => Promise<void>;

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10h_line_chat'));
});

afterAll(async () => {
  await drop();
});

describe('line chat store', () => {
  it('has no chat before the first message', async () => {
    expect(await hasLineChat(client, A)).toBe(false);
    expect(await loadLineChat(client, A)).toEqual([]);
  });

  it('keeps the messages of a line in order, past ten (numeric order, not text)', async () => {
    for (let i = 0; i < 6; i += 1) {
      await storeLineUserMessage(client, A, `question ${String(i)}`, NOW);
      await storeLineAssistantMessage(client, A, reply(`answer ${String(i)}`), NOW);
    }
    const messages = await loadLineChat(client, A);
    expect(messages).toHaveLength(12);
    expect(messages.map((m) => m.text).slice(-2)).toEqual(['question 5', 'answer 5']);
    expect(messages[1]?.drafts).toEqual([{ kind: 'headline', text: 'Spin now' }]);
    expect(messages[1]?.thinking).toBe('thought');
    expect(await hasLineChat(client, A)).toBe(true);
  });

  it('never shows one line the messages of another', async () => {
    await storeLineUserMessage(client, B, 'about deposits', NOW);
    expect((await loadLineChat(client, B)).map((m) => m.text)).toEqual(['about deposits']);
    expect((await loadLineChat(client, A)).some((m) => m.text === 'about deposits')).toBe(false);
  });

  it('stores notices on a message', async () => {
    const messages = await loadLineChat(client, B);
    const id = messages[0]?.id ?? fail();
    await storeLineMessageNotices(client, id, [{ kind: 'simple_mode' }]);
    expect((await loadLineChat(client, B))[0]?.notices).toEqual([{ kind: 'simple_mode' }]);
  });

  it('keeps a message when the draft it changed is deleted', async () => {
    const { rows: b } = await client.query<{ id: string }>(
      `INSERT INTO generation_batches (settings, created_at) VALUES ('{}', now()) RETURNING id::text`,
    );
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO generated_promotions
         (batch_id, position, origin, promotion, reasons, created_at, updated_at)
       VALUES ($1, 0, '{}', '{}', '[]', now(), now()) RETURNING id::text`,
      [b[0]?.id ?? fail()],
    );
    const draftId = rows[0]?.id ?? fail();
    await storeLineAssistantMessage(client, B, { ...reply('changed'), draftId }, NOW);
    await client.query(`DELETE FROM generated_promotions WHERE id = $1`, [draftId]);
    expect((await loadLineChat(client, B)).at(-1)?.text).toBe('changed');
  });
});

describe('spend of the line chat', () => {
  it('reserves a call by its line and counts it with every chat call', async () => {
    const before = await chatSpend(client, NOW);
    await reserveCall(client, {
      lineKey: 'casino:signup_reward:free_spins',
      model: CHAT_MODEL,
      worstUsd: 0.5,
      now: NOW,
    });
    const after = await chatSpend(client, NOW);
    expect(after.dayUsd - before.dayUsd).toBeCloseTo(0.5);
    const { rows } = await client.query<{ line_key: string | null; promotion_id: string | null }>(
      `SELECT line_key, promotion_id::text FROM ai_calls ORDER BY id DESC LIMIT 1`,
    );
    expect(rows[0]).toEqual({ line_key: 'casino:signup_reward:free_spins', promotion_id: null });
  });
});
