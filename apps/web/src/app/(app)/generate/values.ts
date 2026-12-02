/**
 * Plain words for a generated promotion's values and the reason behind each one (decision 31: a
 * value always says where it came from). Labels come from the one shared label list
 * (`@betpromo/alert/format`), so no field key ever reaches the screen.
 */
import { fieldLabel, valueText } from '@betpromo/alert/format';
import type { Component, ParsedPromotion } from '@betpromo/domain';
import type { At, Reason, SourceValue } from '@betpromo/generation';
import { LIMIT_LABEL, NOT_SET } from './copy.ts';

/** The fields read first in an offer, then its main terms. */
const KEY_ORDER = [
  'match_percent',
  'max_bonus',
  'spins_count',
  'spin_value',
  'cashback_percent',
  'max_amount',
  'reward_amount',
  'prize_pool',
  'wagering_requirement',
  'is_wager_free',
  'max_win',
  'expiry_days',
] as const;

/** Up to `max` of the promotion's set values, in reading order: "Deposit match 100%". */
export function keyValues(promotion: ParsedPromotion, max = 4): string[] {
  const out: string[] = [];
  for (const component of promotion.components) {
    const fields = component as unknown as Readonly<Record<string, unknown>>;
    for (const field of KEY_ORDER) {
      const value = fields[field];
      if (value === undefined) continue;
      out.push(`${fieldLabel(field)} ${valueText(field, value, promotion.currency)}`);
    }
  }
  if (promotion.min_deposit !== undefined) {
    out.push(
      `${fieldLabel('min_deposit')} ${valueText('min_deposit', promotion.min_deposit, promotion.currency)}`,
    );
  }
  return out.slice(0, max);
}

/** Promotion-level fields shown on the page, in order. Name and the terms text show apart. */
const PROMOTION_FIELDS = [
  'min_deposit',
  'currency',
  'new_customers_only',
  'country_restrictions',
  'starts_on',
  'ends_on',
  'terms_url',
] as const;

export interface FieldLine {
  readonly at: At;
  /** The level the value sits in, for a component that states its values as levels. */
  readonly level?: number;
  /** The stored field name: used only as a test hook, never shown. */
  readonly field: string;
  readonly label: string;
  readonly value: string;
  /** A key term the draft does not set: shown as "Not set", with no reason. */
  readonly missing?: true;
}

/**
 * Key terms an operator expects in an offer. A draft that does not set one shows it as "Not set"
 * (second user test, 2026-12-02: no expiry, games or maximum stake, and nothing said so).
 */
const KEY_PROMOTION_TERMS = ['starts_on', 'ends_on'] as const;
const KEY_COMPONENT_TERMS = ['expiry_days', 'eligible_games', 'max_stake'] as const;

const notSet = (at: At, field: string): FieldLine => ({
  at,
  field,
  label: fieldLabel(field),
  value: NOT_SET,
  missing: true,
});

/** The promotion-level key terms the promotion does not set. */
export function missingPromotionLines(promotion: ParsedPromotion): FieldLine[] {
  const fields = promotion as unknown as Readonly<Record<string, unknown>>;
  return KEY_PROMOTION_TERMS.flatMap((f) =>
    fields[f] === undefined ? [notSet('promotion', f)] : [],
  );
}

/** The key terms a component sets neither itself nor in every one of its levels. */
export function missingComponentLines(component: Component, at: number): FieldLine[] {
  const own = component as unknown as Readonly<Record<string, unknown>>;
  const levels = (component.levels ?? []) as readonly Readonly<Record<string, unknown>>[];
  return KEY_COMPONENT_TERMS.flatMap((f) => {
    const stated =
      own[f] !== undefined || (levels.length > 0 && levels.every((l) => l[f] !== undefined));
    return stated ? [] : [notSet(at, f)];
  });
}

export function promotionLines(promotion: ParsedPromotion): FieldLine[] {
  const fields = promotion as unknown as Readonly<Record<string, unknown>>;
  return PROMOTION_FIELDS.flatMap((field) => {
    const value = fields[field];
    if (value === undefined) return [];
    return [
      {
        at: 'promotion' as const,
        field,
        label: fieldLabel(field),
        value: valueText(field, value, promotion.currency),
      },
    ];
  });
}

/** One level of a component: its condition and the values it states. */
export interface LevelLines {
  readonly level: number;
  readonly condition: string;
  readonly values: FieldLine[];
}

/** A component's logic answers, every value it states, then each of its levels. */
export function componentLines(
  component: Component,
  at: number,
  currency: string | undefined,
): {
  readonly logic: FieldLine[];
  readonly values: FieldLine[];
  readonly levels: LevelLines[];
} {
  const logic = Object.entries(component.logic).flatMap(([question, answer]) =>
    answer === undefined
      ? []
      : [
          {
            at,
            field: `logic.${question}`,
            label: fieldLabel(`logic.${question}`),
            value: valueText(`logic.${question}`, answer.value),
          },
        ],
  );
  const values = Object.entries(component).flatMap(([field, value]) =>
    field === 'vertical' || field === 'logic' || field === 'levels' || value === undefined
      ? []
      : [{ at, field, label: fieldLabel(field), value: valueText(field, value, currency) }],
  );
  const levels = (component.levels ?? []).map((stated, level) => ({
    level,
    condition: stated.condition,
    values: Object.entries(stated).flatMap(([field, value]) =>
      field === 'condition' || value === undefined
        ? []
        : [
            {
              at,
              level,
              field,
              label: fieldLabel(field),
              value: valueText(field, value, currency),
            },
          ],
    ),
  }));
  return { logic, values, levels };
}

/** The reason of a value: on the component or promotion, or in one level of a component. */
export function reasonFor(
  reasons: readonly Reason[],
  at: At,
  field: string,
  level?: number,
): Reason | undefined {
  return reasons.find((r) => r.at === at && r.field === field && r.level === level);
}

/**
 * "leovegas.com 0.15 EUR and 0.1 EUR, spinfield.example 0.2 EUR": each competitor named once, in
 * the order it first appears, with each value it states said once.
 */
function sourcesText(
  sources: readonly SourceValue[],
  field: string,
  currency: string | undefined,
): string {
  const groups = new Map<string, { label: string; values: string[] }>();
  for (const s of sources) {
    const group = groups.get(s.competitor_id) ?? { label: s.competitor_label, values: [] };
    const value = valueText(field, s.value, currency);
    if (!group.values.includes(value)) group.values.push(value);
    groups.set(s.competitor_id, group);
  }
  return [...groups.values()]
    .map(({ label, values }) => {
      const last = values[values.length - 1] ?? '';
      const list = values.length <= 1 ? last : `${values.slice(0, -1).join(', ')} and ${last}`;
      return `${label} ${list}`;
    })
    .join(', ');
}

const competitors = (sources: readonly SourceValue[]): string =>
  [...new Set(sources.map((s) => s.competitor_label))].join(', ');

/**
 * A short caption for a value: "from leovegas.com 35x, spinfield.example 40x" with the stance rule
 * that picked it. The full reason text stays available beside it.
 */
export function reasonCaption(reason: Reason, currency: string | undefined): string {
  switch (reason.kind) {
    case 'value': {
      const from = sourcesText(reason.sources, reason.field, currency);
      if (reason.rule === 'median') {
        // One value only (one competitor, or all state the same): "middle" would suggest an
        // average of several (third user test, 2026-12-02).
        const one = new Set(reason.sources.map((s) => s.value)).size === 1;
        return one ? `Same as ${from}` : `Middle value, from ${from}`;
      }
      const best = reason.decisive[0]?.value;
      const fromBest = sourcesText(reason.decisive, reason.field, currency);
      if (best === reason.value) return `Matches the best value, from ${fromBest}`;
      // The stance is 10% better but at least one unit, so a small value moves by more than 10%
      // (3x to 2x is 33%): say the real difference, never a fixed 10%.
      if (typeof best !== 'number' || best === 0) return `Better than the best, from ${fromBest}`;
      const percent = Math.round((Math.abs(reason.value - best) / best) * 100);
      return `${String(percent)}% better than the best, from ${fromBest}`;
    }
    case 'most_common':
      return `Most common, from ${competitors(reason.sources)}`;
    case 'logic':
      if (reason.rule === 'starter') return 'Starter offer';
      return `As stated by ${competitors(reason.sources)}`;
    case 'limit':
      if (!reason.applied) {
        return `Your generation limit (${LIMIT_LABEL[reason.limit]}) is in another currency: not applied`;
      }
      return `${reason.value > reason.before ? 'Raised' : 'Lowered'} by your generation limit (${LIMIT_LABEL[reason.limit]})`;
    case 'rule':
      if (!reason.applied) return `Rule ${reason.rule_id} could not be applied`;
      if (reason.template === 'MAX_WAGERING') return `Limited by rule ${reason.rule_id}`;
      if (reason.template === 'PROHIBITED_PHRASE')
        return `Words removed for rule ${reason.rule_id}`;
      return `Added for rule ${reason.rule_id}, from competitors`;
    case 'base':
      return reason.source.party === 'own'
        ? `From your promotion ${reason.source.promotion_name ?? ''}`
        : reason.source.party === 'competitor'
          ? `From ${reason.source.label} · ${reason.source.promotion_name ?? ''}`
          : 'From the generated draft of this line';
    case 'edited':
      return 'You set this in the chat';
  }
}

/**
 * What the operator's generation limits and rules did to this draft, in the order they did it: each
 * changed value, each value they could not change, each word taken out of the text. A value the
 * operator changed later in the chat is theirs, so its note is no longer shown.
 */
export function ruleNotes(reasons: readonly Reason[]): string[] {
  return reasons.flatMap((r) => (r.kind === 'rule' || r.kind === 'limit' ? [r.text] : []));
}
