/**
 * Budget guard for a manual scan (spec §6.5, owner decisions M3 and M11). Wraps a ModelClient and
 * refuses a call BEFORE it starts when it could pass the run limit, the month limit or the call
 * limit. Once it refused a call (a limit, or no credit), it refuses every later call with the same
 * reason: the run has ended there. Worker only: it imports the parser package, so the web app must
 * not import it.
 *
 * What a call counts: the usage the reply reports, at the answering model's price; without usage,
 * an API error answer with an HTTP status (4xx, 429, 529: refused before any work, not billed)
 * counts $0, and a failure without a status (network error, an error in the middle of the stream,
 * a thrown call) counts its worst case, because it may have been billed.
 */
import { PRICES, costUsd, type ModelId, type Price } from '@betpromo/domain';
import type { ModelClient, ModelReply, ModelRequest, Usage } from '@betpromo/parser';
import type { ScanLimits } from './limits.ts';

/**
 * Why a scan's reading ended early. All but 'run_lost' are end reasons of a run. 'run_lost': the run
 * is no longer this worker's (manual/run.ts); it is never written to the run, only to the scan's
 * own report.
 */
export type HaltReason =
  'stopped_by_you' | 'run_limit' | 'month_limit' | 'call_limit' | 'no_credit' | 'run_lost';

export class ScanHalted extends Error {
  constructor(readonly reason: HaltReason) {
    super(`scan halted: ${reason}`);
    this.name = 'ScanHalted';
  }
}

/** One model call as the guard saw it: what the API reported and how it was counted. */
export interface CallRecord {
  /** The answering model, or the requested one when there was no answer. */
  readonly model: string;
  /** The usage the reply reported; absent when it reported none. */
  readonly usage?: Usage;
  /** Counted at its worst case: a failure that may have been billed but reported no usage. */
  readonly worstCase: boolean;
  /** HTTP status of an error answer. */
  readonly status?: number;
  /** The error of a failed call (an error answer or a thrown call). */
  readonly error?: string;
}

export interface Ledger {
  readonly limits: ScanLimits;
  readonly monthSpentBefore: number;
  /** Persists spend (via addSpend) and the call. Awaited after every completed call. */
  record(usd: number, call: CallRecord): Promise<void>;
}

/**
 * The most input tokens a request can bill: its UTF-8 byte length. Tokens are byte-level, each one
 * covers at least one byte, so this holds for any text (real text averages several bytes per token,
 * far more slack than the few tokens the API adds around the request).
 */
export function inputTokenBound(req: ModelRequest): number {
  return (
    Buffer.byteLength(req.system, 'utf8') +
    Buffer.byteLength(req.user, 'utf8') +
    Buffer.byteLength(JSON.stringify(req.schema), 'utf8')
  );
}

const PER_MILLION = 1_000_000;

/** The most expensive price in every column, used for a model id we do not know. */
const MOST_EXPENSIVE: Price = Object.values(PRICES).reduce<Price>(
  (a, p) => ({
    input: Math.max(a.input, p.input),
    output: Math.max(a.output, p.output),
    cacheRead: Math.max(a.cacheRead, p.cacheRead),
    cacheWrite: Math.max(a.cacheWrite, p.cacheWrite),
  }),
  { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
);

function priceOf(model: string): Price {
  return (PRICES as Readonly<Record<string, Price | undefined>>)[model] ?? MOST_EXPENSIVE;
}

/**
 * The most one request can cost: the input bound plus every output token it allows. Input is
 * priced at the dearer of input and cacheWrite, because the adapter sends `system` with
 * cache_control, so input tokens may bill as cache writes.
 */
export function worstCaseUsd(req: ModelRequest, model: ModelId): number {
  return worstCaseAt(req, priceOf(model));
}

function worstCaseAt(req: ModelRequest, p: Price): number {
  return (
    (inputTokenBound(req) * Math.max(p.input, p.cacheWrite) + req.maxTokens * p.output) /
    PER_MILLION
  );
}

/** The requested model itself, or a dated snapshot of it (`<id>-YYYYMMDD`): the same price. */
function sameModel(answered: string, requested: ModelId): boolean {
  if (answered === requested) return true;
  return (
    answered.startsWith(`${requested}-`) && /^\d{8}$/.test(answered.slice(requested.length + 1))
  );
}

export function isNoCredit(reply: Extract<ModelReply, { ok: false }>): boolean {
  if (reply.status === 402) return true;
  return (
    reply.status === 400 &&
    reply.errorType === 'invalid_request_error' &&
    /credit balance/i.test(reply.error)
  );
}

function realCostUsd(model: string, reply: ModelReply): number | undefined {
  const usage = reply.usage;
  if (usage === undefined) return undefined;
  if (model in PRICES) return costUsd(model as ModelId, usage, false);
  const p = MOST_EXPENSIVE;
  return (
    (usage.input_tokens * p.input +
      usage.output_tokens * p.output +
      (usage.cache_read_input_tokens ?? 0) * p.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite) /
    PER_MILLION
  );
}

export function budgetedClient(
  inner: ModelClient,
  ledger: Ledger,
  model: ModelId,
): ModelClient & { readonly spent: number; readonly calls: number } {
  let spent = 0;
  let reserved = 0;
  let calls = 0;
  // Once a reply names another model than the one requested, every reservation is the dearest.
  let escalated = false;
  // The first halt ends the run: every later call is refused with the same reason.
  let halted: HaltReason | undefined;
  const halt = (reason: HaltReason): ScanHalted => {
    halted = reason;
    return new ScanHalted(reason);
  };
  const { runUsd, monthUsd, modelCalls } = ledger.limits;

  return {
    get spent() {
      return spent;
    },
    get calls() {
      return calls;
    },
    async complete(req) {
      if (halted !== undefined) throw new ScanHalted(halted);
      const worst = escalated ? worstCaseAt(req, MOST_EXPENSIVE) : worstCaseUsd(req, model);
      // Check and reserve in one synchronous step, so two calls in flight cannot both pass.
      if (calls >= modelCalls) throw halt('call_limit');
      if (spent + reserved + worst > runUsd) throw halt('run_limit');
      if (ledger.monthSpentBefore + spent + reserved + worst > monthUsd) {
        throw halt('month_limit');
      }
      calls += 1;
      reserved += worst;

      let reply: ModelReply;
      try {
        reply = await inner.complete(req);
      } catch (error) {
        // Unknown whether it was billed: count the worst case, then pass the error on. A failed
        // record never hides the call's own error (the worst case still counts in this run).
        reserved -= worst;
        spent += worst;
        try {
          await ledger.record(worst, {
            model,
            worstCase: true,
            error: error instanceof Error ? error.message : String(error),
          });
        } catch (recordError) {
          console.error('budget guard: cannot store the spend of a failed call', recordError);
        }
        throw error;
      }
      reserved -= worst;
      const answered = reply.ok && reply.model !== undefined ? reply.model : model;
      const known = sameModel(answered, model);
      if (!known) escalated = true;
      const real = realCostUsd(known ? model : answered, reply);
      // No usage: an error answer with an HTTP status was not billed; anything else may have been.
      const worstCase = real === undefined && (reply.ok || reply.status === undefined);
      const cost = real ?? (worstCase ? worst : 0);
      spent += cost;
      await ledger.record(cost, {
        model: answered,
        ...(reply.usage === undefined ? {} : { usage: reply.usage }),
        worstCase,
        ...(!reply.ok && reply.status !== undefined ? { status: reply.status } : {}),
        ...(reply.ok ? {} : { error: reply.error }),
      });
      if (!reply.ok && isNoCredit(reply)) throw halt('no_credit');
      return reply;
    },
  };
}
