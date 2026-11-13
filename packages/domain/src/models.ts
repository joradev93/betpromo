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
