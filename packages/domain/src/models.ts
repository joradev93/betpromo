/**
 * The single place any model id may appear (CLAUDE.md rule 9).
 *
 * Every other module imports a role from here and never names a model directly.
 * tests/guards/model-ids.unit.test.ts fails the build if a model id string appears
 * in any other source file.
 *
 * Which role uses which model is not a locked decision yet. The roles below are
 * placeholders until the phases that call a model (S03 parser, S09 generation) assign them.
 */
export const MODELS = {
  /** Highest-capability model. */
  opus: 'claude-opus-5-5',
  /** Balanced model. */
  sonnet: 'claude-sonnet-5-5',
  /** Fastest, lowest-cost model. */
  haiku: 'claude-haiku-5-5',
} as const;

export type ModelKey = keyof typeof MODELS;
export type ModelId = (typeof MODELS)[ModelKey];

/** S03 acceptance runs on Opus (logic classification design, decision 7, 2026-11-14). */
export const PARSER_MODEL: ModelId = MODELS.opus;

/** Manual and night scans (owner decision M4, 2026-11-30). S03b stays on PARSER_MODEL. */
export const SCAN_PARSER_MODEL: ModelId = MODELS.sonnet;

/** The generation chat (S10g, decision C1, 2026-12-01). */
export const CHAT_MODEL: ModelId = MODELS.sonnet;

/** Dollars per million tokens (Anthropic first-party list prices, checked 2026-11-14). */
export interface Price {
  readonly input: number;
  readonly output: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
}

export const PRICES: Readonly<Record<ModelId, Price>> = {
  [MODELS.opus]: { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  [MODELS.sonnet]: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  [MODELS.haiku]: { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
};

export interface TokenUsage {
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly cache_read_input_tokens?: number | null;
  readonly cache_creation_input_tokens?: number | null;
}

/** Cost of one response in dollars. The Message Batches API bills half. */
export function costUsd(model: ModelId, usage: TokenUsage, batch: boolean): number {
  const p = PRICES[model];
  const dollars =
    (usage.input_tokens * p.input +
      usage.output_tokens * p.output +
      (usage.cache_read_input_tokens ?? 0) * p.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite) /
    1_000_000;
  return batch ? dollars / 2 : dollars;
}
