/**
 * Plain words for a generated promotion's values and the reason behind each one (decision 31: a
 * value always says where it came from). Labels come from the one shared label list
 * (`@betpromo/alert/format`), so no field key ever reaches the screen.
 */
import { fieldLabel, valueText } from '@betpromo/alert/format';
import type { Component, ParsedPromotion } from '@betpromo/domain';
import type { At, Reason, SourceValue } from '@betpromo/generation';
import { LIMIT_LABEL } from './copy.ts';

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
  /** The stored field name: used only as a test hook, never shown. */
  readonly field: string;
  readonly label: string;
  readonly value: string;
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

/** A component's logic answers, then every value it states. */
export function componentLines(
  component: Component,
  at: number,
  currency: string | undefined,
): { readonly logic: FieldLine[]; readonly values: FieldLine[] } {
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
    field === 'vertical' || field === 'logic' || value === undefined
      ? []
      : [{ at, field, label: fieldLabel(field), value: valueText(field, value, currency) }],
  );
  return { logic, values };
}

export function reasonFor(reasons: readonly Reason[], at: At, field: string): Reason | undefined {
  return reasons.find((r) => r.at === at && r.field === field);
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
      if (reason.rule === 'median') return `Middle value, from ${from}`;
      const best = reason.decisive[0]?.value;
      return best === reason.value
        ? `Matches the best value, from ${sourcesText(reason.decisive, reason.field, currency)}`
        : `10% better than the best, from ${sourcesText(reason.decisive, reason.field, currency)}`;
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
