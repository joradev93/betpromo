/**
 * A draft the AI chat creates from a base promotion after a discussed change (S10h, spec
 * `2026-12-02-line-page-design.md` §2 goal 7, §7.3). Pure: no storage, no model.
 *
 * - Only the base's components on the line are copied, each with its logic answers and value
 *   fields; `choice_group` stays behind (it names the base's other components).
 * - The draft is named like every generated draft, from the line. From an own base `currency`,
 *   `min_deposit` and `new_customers_only` are copied too; from a competitor base only `currency`.
 *   A competitor's name, terms link, dates and restrictions are its campaign facts, never copied.
 * - Every copied value carries a `base` reason naming the base; the discussed change goes through
 *   `applyPatch` (decision 32) and its fields carry `edited` reasons; then the operator's limits and
 *   the rule repair run as for a generated draft. So every value names its source (CLAUDE.md
 *   rule 2).
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { LOGIC_QUESTION_NAMES, rowOf } from '@betpromo/domain';
import { fieldLabel, valueText } from '@betpromo/alert/format';
import { recordEdits, whyRefused } from './chat.ts';
import { nameOf } from './generate.ts';
import type { Patch, PatchOp } from './patch.ts';
import { applyPatch } from './patch.ts';
import type { Draft, DraftComponent } from './render.ts';
import { finalize, toDraft } from './render.ts';
import { NO_FILL, applyLimits, repairDraft } from './repair.ts';
import type {
  At,
  BaseRef,
  ComplianceContext,
  GeneratedPromotion,
  GenerationLimits,
  Reason,
  TargetLine,
} from './types.ts';

export type { BaseRef } from './types.ts';

export interface BaseDraftInput {
  readonly base: ParsedPromotion;
  readonly ref: BaseRef;
  readonly line: TargetLine;
  /** The discussed change: at least one op, components numbered as the base numbers them. */
  readonly patch: Patch;
  /** How many competitors cover the line, for the origin. */
  readonly coveredBy: number;
  readonly limits?: GenerationLimits;
  readonly rules?: ComplianceContext;
  /**
   * The base's own reasons, for a `generator` base (the generator's draft is never stored): a
   * copied value keeps the reason that names its competitor and stance.
   */
  readonly baseReasons?: readonly Reason[];
}

const NOT_COPIED_FROM_COMPONENT = new Set(['vertical', 'logic', 'choice_group']);

const fromText = (ref: BaseRef): string =>
  ref.party === 'own'
    ? `your promotion "${ref.promotion_name ?? ''}"`
    : ref.party === 'competitor'
      ? `${ref.label} · "${ref.promotion_name ?? ''}"`
      : 'the generated draft of this line';

function baseReason(
  ref: BaseRef,
  at: At,
  field: string,
  value: unknown,
  currency: string | undefined,
): Reason {
  return {
    kind: 'base',
    at,
    field,
    value,
    source: ref,
    text: `${fieldLabel(field)} ${valueText(field, value, currency)}: from ${fromText(ref)}.`,
  };
}

function onLine(promotion: ParsedPromotion, line: TargetLine): number[] {
  return promotion.components.flatMap((c, i) => {
    if (c.vertical !== line.vertical && c.vertical !== 'multi') return [];
    const form = c.logic.reward_form?.value ?? 'not_stated';
    return rowOf(c.logic) === line.row && form === line.form ? [i] : [];
  });
}

/** The draft, or `{ refused }` with a plain reason when it cannot be made. */
export function draftFromBase(
  input: BaseDraftInput,
): GeneratedPromotion | { readonly refused: string } {
  const { base, ref, line, patch } = input;
  if (!Array.isArray(patch.ops) || patch.ops.length === 0) {
    return {
      refused: 'Nothing was discussed to change, so no draft was made. Ask what to change first.',
    };
  }
  const indexes = onLine(base, line);
  if (indexes.length === 0) {
    return {
      refused: 'That promotion has nothing on this line, so it cannot be the base of its draft.',
    };
  }

  const currency = base.currency;
  const source = toDraft(base);
  const reasons: Reason[] = [];
  /** The reason of a copied value: the base's own when it has one, else one naming the base. */
  const reasonFor = (from: At, at: At, field: string, value: unknown, level?: number): Reason => {
    const own = input.baseReasons?.find(
      (r) => r.at === from && r.field === field && r.level === level,
    );
    if (own !== undefined) return { ...own, at } as Reason;
    const reason = baseReason(ref, at, field, value, currency);
    if (level === undefined) return reason;
    return { ...reason, level, text: `Level ${String(level + 1)}: ${reason.text}` };
  };
  const components: DraftComponent[] = indexes.map((index, at) => {
    const from = source.components[index] ?? { vertical: line.vertical, logic: {} };
    const out: Record<string, unknown> = { vertical: line.vertical, logic: from.logic };
    for (const q of LOGIC_QUESTION_NAMES) {
      const value = from.logic[q];
      if (value !== undefined) reasons.push(reasonFor(index, at, `logic.${q}`, value));
    }
    for (const [field, value] of Object.entries(from)) {
      if (NOT_COPIED_FROM_COMPONENT.has(field) || value === undefined) continue;
      out[field] = value;
      if (field === 'levels' && Array.isArray(value)) {
        // One reason per level value, so each one says where it came from.
        (value as readonly Readonly<Record<string, unknown>>[]).forEach((level, i) => {
          for (const [f, v] of Object.entries(level)) reasons.push(reasonFor(index, at, f, v, i));
        });
        continue;
      }
      reasons.push(reasonFor(index, at, field, value));
    }
    return out as DraftComponent;
  });

  const top: Record<string, unknown> = {};
  const copyTop = (
    field: 'currency' | 'min_deposit' | 'new_customers_only' | 'starts_on' | 'ends_on',
  ) => {
    const value = base[field];
    if (value === undefined) return;
    top[field] = value;
    reasons.push(reasonFor('promotion', 'promotion', field, value));
  };
  copyTop('currency');
  if (ref.party === 'own') {
    copyTop('min_deposit');
    copyTop('new_customers_only');
    // The operator's own dates stay (second user test, 2026-12-02); a competitor's never do.
    copyTop('starts_on');
    copyTop('ends_on');
  }

  // The model names components as the base numbers them (its facts show the whole base): map each
  // op to the draft's own numbering, and refuse an op on a component that is not on this line.
  const ops: PatchOp[] = [];
  for (const op of patch.ops) {
    if (op.at === 'promotion') {
      ops.push(op);
      continue;
    }
    const at = indexes.indexOf(op.at);
    if (at === -1) {
      return {
        refused: `Component ${String(op.at + 1)} of that promotion is not on this line, so the draft does not have it.`,
      };
    }
    ops.push({ ...op, at });
  }
  const change: Patch = { ops };

  const start = finalize({
    name: nameOf(line.vertical, line.row, line.form),
    ...top,
    components,
  } as Draft);
  let changed: ParsedPromotion;
  try {
    changed = applyPatch(start, change);
  } catch {
    return { refused: whyRefused(start, change) };
  }
  let draft = toDraft(changed);
  let edited = recordEdits(reasons, change, start);
  if (input.limits !== undefined)
    ({ draft, reasons: edited } = applyLimits(draft, edited, input.limits));
  const origin = { kind: 'chat' as const, ...line, covered_by: input.coveredBy, base: ref };
  if (input.rules === undefined) return { promotion: finalize(draft), reasons: edited, origin };
  const repaired = repairDraft(draft, edited, input.rules, NO_FILL);
  return { promotion: repaired.promotion, reasons: repaired.reasons, origin };
}
