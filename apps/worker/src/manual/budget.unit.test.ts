import type { ModelReply, ModelRequest } from '@betpromo/parser';
import { MODELS } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import {
  ScanHalted,
  budgetedClient,
  inputTokenBound,
  isNoCredit,
  worstCaseUsd,
  type CallRecord,
  type Ledger,
} from './budget.ts';
import type { ScanLimits } from './limits.ts';

const SONNET = MODELS.sonnet;

/**
 * Sonnet: input bound priced at cacheWrite $2.5/M, output $10/M. 100_000 ASCII bytes -> at most
 * 100_000 tokens -> $0.25; 50_000 out -> $0.50; worst case $0.75.
 */
const BIG: ModelRequest = {
  system: 'x'.repeat(40_000),
  user: 'y'.repeat(60_000 - JSON.stringify({}).length),
  schema: {},
  maxTokens: 50_000,
};

function ledger(limits: Partial<ScanLimits> = {}, monthSpentBefore = 0) {
  const recorded: number[] = [];
  const calls: CallRecord[] = [];
  const l: Ledger = {
    limits: { runUsd: 1, monthUsd: 100, modelCalls: 150, ...limits },
    monthSpentBefore,
    record(usd, call) {
      recorded.push(usd);
      calls.push(call);
      return Promise.resolve();
    },
  };
  return { l, recorded, calls };
}

const okReply = (over: Partial<Extract<ModelReply, { ok: true }>> = {}): ModelReply => ({
  ok: true,
  text: '{}',
  stopReason: 'end_turn',
  usage: { input_tokens: 1000, output_tokens: 1000 },
  ...over,
});

function fake(reply: ModelReply | (() => Promise<ModelReply>)) {
  let started = 0;
  return {
    get started() {
      return started;
    },
    complete(): Promise<ModelReply> {
      started += 1;
      return typeof reply === 'function' ? reply() : Promise.resolve(reply);
    },
  };
}

async function haltReason(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof ScanHalted) return e.reason;
    throw e;
  }
  return 'none';
}

describe('worstCaseUsd', () => {
  it('input bound is the UTF-8 byte length: a token covers at least one byte', () => {
    const req: ModelRequest = { system: 'abc', user: 'de', schema: {}, maxTokens: 0 };
    // bytes = 3 + 2 + len("{}") = 7 tokens at $2.5/M (cacheWrite)
    expect(inputTokenBound(req)).toBe(7);
    expect(worstCaseUsd(req, SONNET)).toBeCloseTo((7 * 2.5) / 1_000_000, 12);
  });

  it('counts multi-byte text by bytes, not characters', () => {
    // '€' is 3 bytes in UTF-8: 4 characters may be up to 12 tokens, not 2
    const req: ModelRequest = { system: '', user: '€€€€', schema: {}, maxTokens: 0 };
    expect(inputTokenBound(req)).toBe(12 + 2);
  });

  it('adds maxTokens at the output price', () => {
    expect(worstCaseUsd(BIG, SONNET)).toBeCloseTo(0.75, 6);
  });

  it('prices an unknown model at the most expensive entry', () => {
    const unknown = 'claude-future-9' as unknown as typeof SONNET;
    // most expensive: cacheWrite $5/M on input, output $20/M
    expect(worstCaseUsd(BIG, unknown)).toBeCloseTo(0.5 + 1.0, 6);
  });

  it('prices the input bound at cacheWrite when that is dearer than input', () => {
    // system is sent with cache_control, so input may bill at cacheWrite ($2.5/M, not $2/M)
    const req: ModelRequest = {
      system: '',
      user: 'x'.repeat(1_000_000 - 2),
      schema: {},
      maxTokens: 0,
    };
    expect(worstCaseUsd(req, SONNET)).toBeCloseTo((1_000_000 * 2.5) / 1_000_000, 9);
  });
});

describe('isNoCredit', () => {
  it('true for the 400 credit-balance shape', () => {
    expect(
      isNoCredit({
        ok: false,
        status: 400,
        errorType: 'invalid_request_error',
        error: 'Your credit balance is too low to access the Anthropic API',
      }),
    ).toBe(true);
  });
  it('true for 402', () => {
    expect(isNoCredit({ ok: false, status: 402, error: 'payment required' })).toBe(true);
  });
  it('false for other errors', () => {
    expect(isNoCredit({ ok: false, status: 429, error: 'rate limited' })).toBe(false);
    expect(
      isNoCredit({
        ok: false,
        status: 400,
        errorType: 'invalid_request_error',
        error: 'bad schema',
      }),
    ).toBe(false);
    expect(isNoCredit({ ok: false, error: 'credit balance' })).toBe(false);
  });
});

describe('budgetedClient', () => {
  it('never passes the run limit with two calls in flight', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const inner = fake(async () => {
      await gate;
      return okReply();
    });
    const client = budgetedClient(inner, l, SONNET);
    const first = client.complete(BIG);
    const second = haltReason(client.complete(BIG));
    expect(await second).toBe('run_limit');
    release();
    await first;
    expect(inner.started).toBe(1);
    expect(recorded.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1);
  });

  it('month limit counts spend before this run', async () => {
    const { l } = ledger({ runUsd: 5, monthUsd: 10 }, 9.5);
    const client = budgetedClient(fake(okReply()), l, SONNET);
    expect(await haltReason(client.complete(BIG))).toBe('month_limit');
  });

  it('the 151st call is refused', async () => {
    const { l } = ledger({ runUsd: 1000, monthUsd: 1000, modelCalls: 150 });
    const client = budgetedClient(fake(okReply()), l, SONNET);
    const small: ModelRequest = { system: 's', user: 'u', schema: {}, maxTokens: 10 };
    for (let i = 0; i < 150; i += 1) await client.complete(small);
    expect(client.calls).toBe(150);
    expect(await haltReason(client.complete(small))).toBe('call_limit');
    expect(client.calls).toBe(150);
  });

  it('every call is recorded with what the API reported and how it was counted (call log)', async () => {
    const { l, calls } = ledger({ runUsd: 5 });
    const replies: (ModelReply | Error)[] = [
      okReply({ model: SONNET, usage: { input_tokens: 1000, output_tokens: 500 } }),
      { ok: false, status: 529, errorType: 'overloaded_error', error: 'HTTP 529: Overloaded' },
      { ok: false, error: 'stream ended' },
      new Error('socket hang up'),
    ];
    const inner = {
      complete: () => {
        const next = replies.shift();
        return next instanceof Error ? Promise.reject(next) : Promise.resolve(next as ModelReply);
      },
    };
    const client = budgetedClient(inner, l, SONNET);
    await client.complete(BIG);
    await client.complete(BIG);
    await client.complete(BIG);
    await expect(client.complete(BIG)).rejects.toThrow('socket hang up');
    expect(calls).toEqual([
      {
        model: SONNET,
        usage: { input_tokens: 1000, output_tokens: 500 },
        worstCase: false,
      },
      { model: SONNET, worstCase: false, status: 529, error: 'HTTP 529: Overloaded' },
      { model: SONNET, worstCase: true, error: 'stream ended' },
      { model: SONNET, worstCase: true, error: 'socket hang up' },
    ]);
  });

  it('real cost replaces the reservation', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    const client = budgetedClient(
      fake(okReply({ model: SONNET, usage: { input_tokens: 1000, output_tokens: 500 } })),
      l,
      SONNET,
    );
    await client.complete(BIG);
    const real = (1000 * 2 + 500 * 10) / 1_000_000;
    expect(recorded).toEqual([real]);
    expect(client.spent).toBeCloseTo(real, 12);
    // the reservation is gone: another call fits under the limit
    await client.complete(BIG);
    expect(client.spent).toBeCloseTo(2 * real, 12);
  });

  it('a failure without an HTTP status (network, mid-stream) counts its worst case', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    const noUsage: ModelReply = { ok: false, error: 'network down' };
    const client = budgetedClient(fake(noUsage), l, SONNET);
    await client.complete(BIG);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toBeCloseTo(0.75, 6);
    expect(client.spent).toBeCloseTo(0.75, 6);
  });

  it('an API error answer with an HTTP status is not billed: $0, reservation released', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    const replies: ModelReply[] = [
      { ok: false, status: 529, errorType: 'overloaded_error', error: 'HTTP 529: Overloaded' },
      { ok: false, status: 429, errorType: 'rate_limit_error', error: 'HTTP 429: rate limited' },
      okReply({ model: SONNET }),
    ];
    const inner = { complete: () => Promise.resolve(replies.shift() as ModelReply) };
    const client = budgetedClient(inner, l, SONNET);
    await client.complete(BIG);
    await client.complete(BIG);
    expect(recorded).toEqual([0, 0]);
    expect(client.spent).toBe(0);
    // Nothing is held back: a third $0.75 worst case still fits under $1.
    await client.complete(BIG);
    expect(client.calls).toBe(3);
  });

  it('an API error answer that reports usage counts that usage', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    const reply: ModelReply = {
      ok: false,
      status: 500,
      error: 'HTTP 500: internal',
      usage: { input_tokens: 1000, output_tokens: 0 },
    };
    const client = budgetedClient(fake(reply), l, SONNET);
    await client.complete(BIG);
    expect(recorded[0]).toBeCloseTo((1000 * 2) / 1_000_000, 12);
  });

  it('unknown answering model is priced at the most expensive entry', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    const client = budgetedClient(
      fake(
        okReply({ model: 'claude-mystery-1', usage: { input_tokens: 1000, output_tokens: 1000 } }),
      ),
      l,
      SONNET,
    );
    await client.complete(BIG);
    expect(recorded[0]).toBeCloseTo((1000 * 4 + 1000 * 20) / 1_000_000, 12);
  });

  it('after a reply from a different model, reservations use the most expensive price', async () => {
    const { l } = ledger({ runUsd: 1 });
    const replies = [
      okReply({ model: MODELS.opus, usage: { input_tokens: 10, output_tokens: 10 } }),
      okReply(),
    ];
    const inner = { complete: () => Promise.resolve(replies.shift() as ModelReply) };
    const client = budgetedClient(inner, l, SONNET);
    await client.complete(BIG); // Sonnet worst case $0.75 fits under $1
    // Opus worst case is $1.50: refused now, though a Sonnet reservation would fit
    expect(await haltReason(client.complete(BIG))).toBe('run_limit');
  });

  it('no credit stops the run, after recording', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    const reply: ModelReply = {
      ok: false,
      status: 400,
      errorType: 'invalid_request_error',
      error: 'Your credit balance is too low',
    };
    const client = budgetedClient(fake(reply), l, SONNET);
    expect(await haltReason(client.complete(BIG))).toBe('no_credit');
    // An error answer with a status is not billed.
    expect(recorded).toEqual([0]);
  });

  it('releases the reservation and keeps the worst case when the inner client throws', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    const client = budgetedClient(
      fake(() => Promise.reject(new Error('boom'))),
      l,
      SONNET,
    );
    await expect(client.complete(BIG)).rejects.toThrow('boom');
    expect(recorded[0]).toBeCloseTo(0.75, 6);
  });

  it('a failed spend record after a thrown call keeps the call error', async () => {
    const l: Ledger = {
      limits: { runUsd: 1, monthUsd: 100, modelCalls: 150 },
      monthSpentBefore: 0,
      record: () => Promise.reject(new Error('database gone')),
    };
    const client = budgetedClient(
      fake(() => Promise.reject(new Error('boom'))),
      l,
      SONNET,
    );
    await expect(client.complete(BIG)).rejects.toThrow('boom');
    // The worst case still counts in this run, though it could not be stored.
    expect(client.spent).toBeCloseTo(0.75, 6);
  });

  it('after a halt every later call is refused with the same reason', async () => {
    const { l } = ledger({ runUsd: 1 });
    const inner = fake(okReply());
    const client = budgetedClient(inner, l, SONNET);
    const huge: ModelRequest = { ...BIG, maxTokens: 1_000_000 };
    expect(await haltReason(client.complete(huge))).toBe('run_limit');
    // A small call would fit, but the run already ended at its limit.
    const small: ModelRequest = { system: 's', user: 'u', schema: {}, maxTokens: 10 };
    expect(await haltReason(client.complete(small))).toBe('run_limit');
    expect(inner.started).toBe(0);
  });

  it('after no credit the next call is refused without calling the API', async () => {
    const { l } = ledger({ runUsd: 1 });
    const inner = fake({
      ok: false,
      status: 402,
      error: 'HTTP 402: payment required',
    });
    const client = budgetedClient(inner, l, SONNET);
    expect(await haltReason(client.complete(BIG))).toBe('no_credit');
    expect(await haltReason(client.complete(BIG))).toBe('no_credit');
    expect(inner.started).toBe(1);
  });

  it('a dated snapshot of the requested model keeps its price', async () => {
    const { l, recorded } = ledger({ runUsd: 1 });
    const dated = `${SONNET}-20261001`;
    const replies = [
      okReply({ model: dated, usage: { input_tokens: 1000, output_tokens: 1000 } }),
      okReply({ model: dated }),
    ];
    const inner = { complete: () => Promise.resolve(replies.shift() as ModelReply) };
    const client = budgetedClient(inner, l, SONNET);
    await client.complete(BIG);
    expect(recorded[0]).toBeCloseTo((1000 * 2 + 1000 * 10) / 1_000_000, 12);
    // No escalation: the next Sonnet worst case ($0.75) still fits under $1.
    await client.complete(BIG);
    expect(client.calls).toBe(2);
  });

  it('another model name that only starts like the requested one escalates', async () => {
    const { l } = ledger({ runUsd: 1 });
    const replies = [okReply({ model: `${SONNET}-1` }), okReply()];
    const inner = { complete: () => Promise.resolve(replies.shift() as ModelReply) };
    const client = budgetedClient(inner, l, SONNET);
    await client.complete(BIG);
    expect(await haltReason(client.complete(BIG))).toBe('run_limit');
  });
});
