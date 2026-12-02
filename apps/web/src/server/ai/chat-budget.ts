/**
 * The chat spend guard (S10g spec §7). Before each model call the route reserves the call's worst
 * case as an `ai_calls` row, so two tabs count each other; after it, the row gets the real cost.
 * The day (00:00 UTC) and month (the 1st, UTC) sums are checked against their own limits.
 *
 * Same counting rules as the manual scan's guard (apps/worker/src/manual/budget.ts, not imported:
 * it imports the parser package): usage is priced at the model that answered; a failure without
 * usage counts its worst case, except an API error answer with an HTTP status (refused before any
 * work, not billed), which counts $0.
 *
 * Separate from the scan limit (C10): only `ai_calls` is read; `manual_scans.spent_usd` never is.
 */
import type { ModelId, TokenUsage } from '@betpromo/domain';
import { PRICES, costUsd } from '@betpromo/domain';
import type { ChatUsage, ModelCall, PartialUsage } from '@betpromo/generation';
import type { ClientBase } from 'pg';

const FEATURE = 'generation_chat';
const PER_MILLION = 1_000_000;
/** The notice shows from this share of either limit. */
const NEAR = 0.8;

export interface ChatLimits {
  readonly dayUsd: number;
  readonly monthUsd: number;
}

export interface ChatSpend {
  readonly dayUsd: number;
  readonly monthUsd: number;
}

function positive(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/** The day and month limits in dollars. A missing or bad value falls back to the default. */
export function chatLimits(env: Record<string, string | undefined> = process.env): ChatLimits {
  return {
    dayUsd: positive(env['BETPROMO_CHAT_DAY_USD'], 5),
    monthUsd: positive(env['BETPROMO_CHAT_MONTH_USD'], 50),
  };
}

/**
 * The most one call can cost. Its input is bounded by the UTF-8 byte length of what is sent (each
 * token covers at least one byte), priced at the dearer of input and cache write because parts of
 * the request carry cache_control; plus every output token the call allows.
 *
 * It covers one model attempt. With the server-side fallback, a declined attempt and the fallback
 * model's answer are both billed; settling corrects the row to the real sum (`iterations`). So a
 * limit can be passed by about one call's cost: the check before a call sees only the reservation.
 */
export function worstCaseUsd(call: ModelCall, model: ModelId, maxTokens: number): number {
  const p = PRICES[model];
  const bytes = Buffer.byteLength(
    JSON.stringify({ system: call.system, messages: call.messages, tools: call.tools }),
    'utf8',
  );
  return (bytes * Math.max(p.input, p.cacheWrite) + maxTokens * p.output) / PER_MILLION;
}

/** Reserved and settled chat costs since the start of the UTC day and of the UTC month of `now`. */
export async function chatSpend(client: ClientBase, now: Date): Promise<ChatSpend> {
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const { rows } = await client.query<{ day: string; month: string }>(
    `SELECT COALESCE(SUM(cost_usd) FILTER (WHERE at >= $2 AND at < $3), 0) AS day,
            COALESCE(SUM(cost_usd), 0) AS month
     FROM ai_calls
     WHERE feature = $1 AND at >= $4 AND at < $5`,
    [FEATURE, dayStart, dayEnd, monthStart, monthEnd],
  );
  // An aggregate without GROUP BY always returns one row; COALESCE makes an empty period $0.
  const sums = rows[0];
  if (sums === undefined) throw new Error('ai_calls: the spend sum returned no row');
  return { dayUsd: Number(sums.day), monthUsd: Number(sums.month) };
}

/**
 * Where the spend stands: `over` once either limit is reached, `near` from 80% of either, else
 * `ok`. `period` says which limit: the month when both are at the same level, because it lasts
 * longer.
 */
export type SpendLevel =
  { readonly level: 'ok' } | { readonly level: 'near' | 'over'; readonly period: 'day' | 'month' };

export function spendLevel(spend: ChatSpend, limits: ChatLimits): SpendLevel {
  if (spend.monthUsd >= limits.monthUsd) return { level: 'over', period: 'month' };
  if (spend.dayUsd >= limits.dayUsd) return { level: 'over', period: 'day' };
  if (spend.monthUsd >= NEAR * limits.monthUsd) return { level: 'near', period: 'month' };
  if (spend.dayUsd >= NEAR * limits.dayUsd) return { level: 'near', period: 'day' };
  return { level: 'ok' };
}

/** Holds a call's worst case before it starts. Returns the `ai_calls` id. */
export async function reserveCall(
  client: ClientBase,
  input: {
    /** The generated promotion of a chat on one promotion. */
    promotionId?: string;
    /** `vertical:row:form` of a line chat (S10h). */
    lineKey?: string;
    model: ModelId;
    worstUsd: number;
    now: Date;
  },
): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO ai_calls (feature, promotion_id, line_key, at, model, state, cost_usd, worst_case)
     VALUES ($1, $2, $3, $4, $5, 'reserved', $6, true)
     RETURNING id`,
    [
      FEATURE,
      input.promotionId ?? null,
      input.lineKey ?? null,
      input.now,
      input.model,
      input.worstUsd,
    ],
  );
  const id = rows[0]?.id;
  if (id === undefined) throw new Error('ai_calls: the reservation was not stored');
  return id;
}

/** A catalogue model, or a dated snapshot of one (`<id>-YYYYMMDD`): the same price. */
function knownModel(answered: string): ModelId | undefined {
  return (Object.keys(PRICES) as ModelId[]).find(
    (id) =>
      answered === id ||
      (answered.startsWith(`${id}-`) && /^\d{8}$/.test(answered.slice(id.length + 1))),
  );
}

/** Usage at the answering model's price; a model we do not know is priced as the dearest one. */
function realCostUsd(answered: string, usage: TokenUsage): number {
  const model = knownModel(answered);
  if (model !== undefined) return costUsd(model, usage, false);
  return Math.max(...(Object.keys(PRICES) as ModelId[]).map((id) => costUsd(id, usage, false)));
}

/**
 * What a reply cost. A reply that took several model attempts (a server-side fallback) is the sum
 * of its attempts, each at its own model's price; otherwise the usage at the answering model.
 */
function replyCostUsd(answered: string, usage: ChatUsage): number {
  if (usage.iterations === undefined || usage.iterations.length === 0) {
    return realCostUsd(answered, usage);
  }
  return usage.iterations.reduce((sum, it) => sum + realCostUsd(it.model, it), 0);
}

/**
 * Replaces a reservation with what the call cost: its usage at the answering model's price (per
 * attempt after a fallback); for a call stopped part way, its usage so far when the model knew it;
 * $0 for an API error answer with an HTTP status; the reserved worst case for any other failure.
 * Throws when `id` is not a reserved call: a call is settled once.
 */
export async function settleCall(
  client: ClientBase,
  id: string,
  result:
    | { usage: ChatUsage; model: string }
    | { failed: true; error: string; status?: number; partial?: PartialUsage },
): Promise<void> {
  const settled = (rowCount: number | null): void => {
    if (rowCount !== 1) throw new Error(`ai_calls: call ${id} is not reserved`);
  };
  const settleAt = async (used: PartialUsage, error: string | null): Promise<void> => {
    const { usage } = used;
    const { rowCount } = await client.query(
      `UPDATE ai_calls
       SET state = 'settled', model = $2, input_tokens = $3, output_tokens = $4,
           cache_read_tokens = $5, cache_write_tokens = $6, cost_usd = $7, worst_case = false,
           error = $8
       WHERE id = $1 AND state = 'reserved'`,
      [
        id,
        used.model,
        usage.input_tokens,
        usage.output_tokens,
        usage.cache_read_input_tokens ?? null,
        usage.cache_creation_input_tokens ?? null,
        replyCostUsd(used.model, usage),
        error,
      ],
    );
    settled(rowCount);
  };
  if ('usage' in result) {
    await settleAt(result, null);
    return;
  }
  if (result.partial !== undefined) {
    await settleAt(result.partial, result.error);
    return;
  }
  if (result.status !== undefined) {
    const { rowCount } = await client.query(
      `UPDATE ai_calls
       SET state = 'settled', cost_usd = 0, worst_case = false, status = $2, error = $3
       WHERE id = $1 AND state = 'reserved'`,
      [id, result.status, result.error],
    );
    settled(rowCount);
    return;
  }
  const { rowCount } = await client.query(
    `UPDATE ai_calls SET state = 'settled', worst_case = true, error = $2
     WHERE id = $1 AND state = 'reserved'`,
    [id, result.error],
  );
  settled(rowCount);
}
