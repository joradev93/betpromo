import { CHAT_MODEL, MODELS, costUsd } from '@betpromo/domain';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../../worker/src/test/db.ts';
import { chatSpend, reserveCall, settleCall } from './chat-budget.ts';

let client: pg.Client;
let drop: () => Promise<void>;
let promotionId: string;
const now = new Date('2026-12-15T10:00:00Z');

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10g_chat_budget'));
});
afterAll(async () => {
  await drop();
});
beforeEach(async () => {
  await client.query('TRUNCATE ai_calls, manual_scans, generation_batches CASCADE');
  const { rows: batch } = await client.query<{ id: string }>(
    `INSERT INTO generation_batches (settings, created_at) VALUES ('{}', $1) RETURNING id`,
    [now],
  );
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO generated_promotions (batch_id, position, origin, promotion, reasons, created_at, updated_at)
     VALUES ($1, 0, '{}', '{}', '[]', $2, $2) RETURNING id`,
    [batch[0]?.id, now],
  );
  promotionId = rows[0]?.id ?? '';
});

interface CallRow {
  state: string;
  cost_usd: string;
  worst_case: boolean;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  cache_read_tokens: number | null;
  cache_write_tokens: number | null;
  status: number | null;
  error: string | null;
}

async function row(id: string): Promise<CallRow> {
  const { rows } = await client.query<CallRow>('SELECT * FROM ai_calls WHERE id = $1', [id]);
  const found = rows[0];
  if (found === undefined) throw new Error(`no ai_calls row ${id}`);
  return found;
}

const reserve = (worstUsd: number, at: Date = now): Promise<string> =>
  reserveCall(client, { promotionId, model: CHAT_MODEL, worstUsd, now: at });

describe('chat budget', () => {
  it('counts a reserved call at its worst case', async () => {
    const id = await reserve(0.25);
    expect(await row(id)).toMatchObject({ state: 'reserved', worst_case: true, model: CHAT_MODEL });
    expect(await chatSpend(client, now)).toEqual({ dayUsd: 0.25, monthUsd: 0.25 });
  });

  it('replaces the reservation with the real cost at the answering model', async () => {
    const id = await reserve(0.25);
    const usage = {
      input_tokens: 1000,
      output_tokens: 500,
      cache_read_input_tokens: 20000,
      cache_creation_input_tokens: 3000,
    };
    await settleCall(client, id, { usage, model: CHAT_MODEL });
    const expected = costUsd(CHAT_MODEL, usage, false);
    expect(await row(id)).toMatchObject({
      state: 'settled',
      worst_case: false,
      model: CHAT_MODEL,
      input_tokens: 1000,
      output_tokens: 500,
      cache_read_tokens: 20000,
      cache_write_tokens: 3000,
      status: null,
      error: null,
    });
    expect(Number((await row(id)).cost_usd)).toBeCloseTo(expected, 6);
    expect((await chatSpend(client, now)).dayUsd).toBeCloseTo(expected, 6);
  });

  it('prices a fallback answer at the model that answered', async () => {
    const id = await reserve(0.25);
    const usage = { input_tokens: 1000, output_tokens: 1000 };
    await settleCall(client, id, { usage, model: MODELS.opus });
    expect(await row(id)).toMatchObject({ model: MODELS.opus, worst_case: false });
    expect(Number((await row(id)).cost_usd)).toBeCloseTo(costUsd(MODELS.opus, usage, false), 6);
  });

  it('prices a dated snapshot as its model and an unknown model as the dearest one', async () => {
    const usage = { input_tokens: 1000, output_tokens: 1000 };
    const dated = await reserve(0.25);
    await settleCall(client, dated, { usage, model: `${CHAT_MODEL}-20261101` });
    expect(Number((await row(dated)).cost_usd)).toBeCloseTo(costUsd(CHAT_MODEL, usage, false), 6);
    const unknown = await reserve(0.25);
    await settleCall(client, unknown, { usage, model: 'some-other-model' });
    expect(Number((await row(unknown)).cost_usd)).toBeCloseTo(
      costUsd(MODELS.opus, usage, false),
      6,
    );
  });

  it("prices a fallback reply per attempt at each attempt's model", async () => {
    const id = await reserve(0.25);
    const declined = {
      model: CHAT_MODEL,
      input_tokens: 1000,
      output_tokens: 200,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    };
    const answered = { ...declined, model: MODELS.opus, output_tokens: 500 };
    await settleCall(client, id, {
      usage: { input_tokens: 1000, output_tokens: 500, iterations: [declined, answered] },
      model: MODELS.opus,
    });
    expect(Number((await row(id)).cost_usd)).toBeCloseTo(
      costUsd(CHAT_MODEL, declined, false) + costUsd(MODELS.opus, answered, false),
      6,
    );
  });

  it('refuses to settle a call that is not reserved', async () => {
    const id = await reserve(0.25);
    const usage = { input_tokens: 1, output_tokens: 1 };
    await settleCall(client, id, { usage, model: CHAT_MODEL });
    await expect(settleCall(client, id, { usage, model: CHAT_MODEL })).rejects.toThrow(
      /not reserved/,
    );
    await expect(settleCall(client, '999999', { failed: true, error: 'x' })).rejects.toThrow(
      /not reserved/,
    );
    await expect(settleCall(client, id, { failed: true, error: 'x', status: 429 })).rejects.toThrow(
      /not reserved/,
    );
  });

  it('settles a stopped call from its usage so far, not the worst case', async () => {
    const id = await reserve(0.3);
    const usage = { input_tokens: 1200, output_tokens: 40, cache_read_input_tokens: 5000 };
    await settleCall(client, id, {
      failed: true,
      error: 'aborted',
      partial: { usage, model: MODELS.opus },
    });
    expect(await row(id)).toMatchObject({
      state: 'settled',
      worst_case: false,
      model: MODELS.opus,
      input_tokens: 1200,
      output_tokens: 40,
      cache_read_tokens: 5000,
      cache_write_tokens: null,
      status: null,
      error: 'aborted',
    });
    expect(Number((await row(id)).cost_usd)).toBeCloseTo(costUsd(MODELS.opus, usage, false), 8);
  });

  it('settles a failure without an HTTP status at the worst case', async () => {
    const id = await reserve(0.25);
    await settleCall(client, id, { failed: true, error: 'socket hang up' });
    expect(await row(id)).toMatchObject({
      state: 'settled',
      worst_case: true,
      status: null,
      error: 'socket hang up',
    });
    expect(Number((await row(id)).cost_usd)).toBe(0.25);
    expect((await chatSpend(client, now)).dayUsd).toBe(0.25);
  });

  it('settles an API error answer with an HTTP status at $0', async () => {
    const id = await reserve(0.25);
    await settleCall(client, id, { failed: true, error: 'HTTP 429: rate limited', status: 429 });
    expect(await row(id)).toMatchObject({
      state: 'settled',
      worst_case: false,
      status: 429,
      error: 'HTTP 429: rate limited',
    });
    expect(Number((await row(id)).cost_usd)).toBe(0);
    expect(await chatSpend(client, now)).toEqual({ dayUsd: 0, monthUsd: 0 });
  });

  it('counts the UTC day and the UTC month', async () => {
    await reserve(1, new Date('2026-12-15T00:00:00Z'));
    await reserve(2, new Date('2026-12-14T23:59:00Z'));
    await reserve(4, new Date('2026-12-01T00:00:00Z'));
    await reserve(8, new Date('2026-11-30T23:59:00Z'));
    expect(await chatSpend(client, now)).toEqual({ dayUsd: 1, monthUsd: 7 });
  });

  it('does not read the manual scan spend (C10)', async () => {
    await client.query(
      `INSERT INTO manual_scans (status, created_at, limits, spent_usd) VALUES ('done', $1, '{}', 9)`,
      [now],
    );
    expect(await chatSpend(client, now)).toEqual({ dayUsd: 0, monthUsd: 0 });
  });
});
