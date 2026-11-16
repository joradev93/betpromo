/**
 * Test-only builders for identity tests. Every promotion goes through parsePromotion, so a test
 * input is a valid ParsedPromotion: each answer's evidence is its value word, written into the
 * description lines of raw_text (never the name line).
 */
import type { LogicQuestion, ParsedPromotion, PromotionRecord, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { signatureOf } from './signature.ts';
import type { Observation } from './types.ts';

export interface ComponentSpec {
  readonly vertical: Vertical;
  readonly answers?: Partial<Record<LogicQuestion, string>>;
  readonly fields?: Readonly<Record<string, unknown>>;
}

export interface PromotionSpec {
  readonly name: string;
  readonly components: readonly ComponentSpec[];
  readonly description?: string;
  readonly fields?: Readonly<Record<string, unknown>>;
}

export function makePromotion(spec: PromotionSpec): ParsedPromotion {
  const words = spec.components.flatMap((c) => Object.values(c.answers ?? {}));
  const raw_text = [spec.name, spec.description ?? 'Offer terms.', words.join(' ')]
    .filter((line) => line !== '')
    .join('\n');
  return parsePromotion({
    name: spec.name,
    raw_text,
    components: spec.components.map((c) => ({
      vertical: c.vertical,
      logic: Object.fromEntries(
        Object.entries(c.answers ?? {}).map(([q, value]) => [q, { value, evidence: value }]),
      ),
      ...c.fields,
    })),
    ...spec.fields,
  });
}

export function observed(
  promotion: ParsedPromotion,
  extra: Partial<Omit<Observation, 'promotion'>> = {},
): Observation {
  return { name: promotion.name, anchors: [], position: 0, ...extra, promotion };
}

export function listed(name: string, extra: Partial<Omit<Observation, 'name'>> = {}): Observation {
  return { name, anchors: [], position: 0, ...extra };
}

export const ODDS_BOOST: ComponentSpec = {
  vertical: 'sports',
  answers: { effect: 'better_odds', attaches_to: 'selection' },
};

/** A stored record that was last seen as this observation. */
export function recordOf(
  id: string,
  obs: Observation,
  extra: Partial<PromotionRecord> = {},
): PromotionRecord {
  return {
    id,
    competitor_id: 'c',
    first_seen: '2026-11-01T00:00:00.000Z',
    last_seen: '2026-11-01T00:00:00.000Z',
    status: 'active',
    anchors: obs.anchors,
    known_fingerprints: [signatureOf(obs)],
    known_names: [obs.name],
    rejected_matches: [],
    name: obs.name,
    ...(obs.promotion === undefined ? {} : { promotion: obs.promotion }),
    position: obs.position,
    ...extra,
  };
}

/** Narrows away undefined in a test; a missing value fails the test with a clear message. */
export function defined<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('expected a value, got undefined');
  return value;
}
