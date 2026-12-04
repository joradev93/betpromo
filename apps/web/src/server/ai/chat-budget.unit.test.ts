import { CHAT_MODEL, PRICES } from '@betpromo/domain';
import type { ModelCall } from '@betpromo/generation';
import { describe, expect, it } from 'vitest';
import { chatLimits, spendLevel, worstCaseUsd } from './chat-budget.ts';

describe('chatLimits', () => {
  it('defaults to $5 a day and $50 a month', () => {
    expect(chatLimits({})).toEqual({ dayUsd: 5, monthUsd: 50 });
  });

  it('reads both settings', () => {
    expect(chatLimits({ BETPROMO_CHAT_DAY_USD: '2.5', BETPROMO_CHAT_MONTH_USD: '20' })).toEqual({
      dayUsd: 2.5,
      monthUsd: 20,
    });
  });

  it('falls back to the default for a bad value', () => {
    expect(chatLimits({ BETPROMO_CHAT_DAY_USD: 'x' }).dayUsd).toBe(5);
    expect(chatLimits({ BETPROMO_CHAT_DAY_USD: '-1' }).dayUsd).toBe(5);
    expect(chatLimits({ BETPROMO_CHAT_MONTH_USD: '' }).monthUsd).toBe(50);
  });
});

describe('spendLevel', () => {
  const limits = { dayUsd: 5, monthUsd: 50 };

  it('is ok below 80% of both limits', () => {
    expect(spendLevel({ dayUsd: 3.99, monthUsd: 39 }, limits)).toEqual({ level: 'ok' });
  });

  it('is near at 80% of either limit, and says which one', () => {
    expect(spendLevel({ dayUsd: 4.0, monthUsd: 10 }, limits)).toEqual({
      level: 'near',
      period: 'day',
    });
    expect(spendLevel({ dayUsd: 1, monthUsd: 40 }, limits)).toEqual({
      level: 'near',
      period: 'month',
    });
  });

  it('is over once either limit is reached, and says which one', () => {
    expect(spendLevel({ dayUsd: 5, monthUsd: 10 }, limits)).toEqual({
      level: 'over',
      period: 'day',
    });
    expect(spendLevel({ dayUsd: 1, monthUsd: 50.01 }, limits)).toEqual({
      level: 'over',
      period: 'month',
    });
  });

  it('names the month when both limits are reached: it lasts longer', () => {
    expect(spendLevel({ dayUsd: 5, monthUsd: 50 }, limits)).toEqual({
      level: 'over',
      period: 'month',
    });
    expect(spendLevel({ dayUsd: 4.5, monthUsd: 45 }, limits)).toEqual({
      level: 'near',
      period: 'month',
    });
  });

  it('is over, not near, when one limit is reached and the other is near', () => {
    expect(spendLevel({ dayUsd: 5, monthUsd: 45 }, limits)).toEqual({
      level: 'over',
      period: 'day',
    });
  });
});

describe('worstCaseUsd', () => {
  const call: ModelCall = {
    system: [{ text: 'You help an operator.', cache: true }],
    messages: [{ role: 'user', content: 'Lower the wagering.' }],
    tools: [{ name: 't', description: 'd', input_schema: { type: 'object' }, strict: true }],
  };

  it('prices the request bytes at the dearer input price plus every allowed output token', () => {
    const p = PRICES[CHAT_MODEL];
    const bytes = Buffer.byteLength(
      JSON.stringify({ system: call.system, messages: call.messages, tools: call.tools }),
      'utf8',
    );
    expect(worstCaseUsd(call, CHAT_MODEL, 1000)).toBeCloseTo(
      (bytes * Math.max(p.input, p.cacheWrite) + 1000 * p.output) / 1_000_000,
      10,
    );
  });

  it('grows with maxTokens', () => {
    expect(worstCaseUsd(call, CHAT_MODEL, 16000)).toBeGreaterThan(
      worstCaseUsd(call, CHAT_MODEL, 1000),
    );
  });

  it('ignores the abort signal', () => {
    const withSignal = { ...call, signal: new AbortController().signal };
    expect(worstCaseUsd(withSignal, CHAT_MODEL, 1000)).toBe(worstCaseUsd(call, CHAT_MODEL, 1000));
  });
});
