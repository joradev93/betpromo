import { describe, expect, it } from 'vitest';
import { MODELS, PARSER_MODEL, PRICES, SCAN_PARSER_MODEL, costUsd } from './models.ts';

describe('model roles and prices', () => {
  it('uses the highest-capability model for the parser (owner decision 7 of the logic design)', () => {
    expect(PARSER_MODEL).toBe(MODELS.opus);
  });

  it('uses Sonnet for manual and night scans while S03b stays on Opus (owner decision M4)', () => {
    expect(SCAN_PARSER_MODEL).toBe(MODELS.sonnet);
    expect(PARSER_MODEL).toBe(MODELS.opus);
  });

  it('has a price for every model', () => {
    for (const id of Object.values(MODELS)) expect(PRICES[id], id).toBeDefined();
  });

  it('prices input and output per million tokens', () => {
    const usage = { input_tokens: 1_000_000, output_tokens: 100_000 };
    expect(costUsd(MODELS.sonnet, usage, false)).toBeCloseTo(3, 10);
  });

  it('halves the cost for a message batch', () => {
    const usage = { input_tokens: 1_000_000, output_tokens: 100_000 };
    expect(costUsd(MODELS.sonnet, usage, true)).toBeCloseTo(1.5, 10);
  });

  it('prices cache reads and cache writes at their own rates', () => {
    const usage = {
      input_tokens: 0,
      output_tokens: 0,
      cache_read_input_tokens: 1_000_000,
      cache_creation_input_tokens: 1_000_000,
    };
    expect(costUsd(MODELS.sonnet, usage, false)).toBeCloseTo(0.1 + 2.5, 10);
  });

  it('treats missing or null cache counts as zero', () => {
    const usage = {
      input_tokens: 0,
      output_tokens: 0,
      cache_read_input_tokens: null,
      cache_creation_input_tokens: null,
    };
    expect(costUsd(MODELS.sonnet, usage, false)).toBe(0);
  });
});
