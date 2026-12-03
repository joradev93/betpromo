/**
 * Apply from the calculator (owner decision, 2026-12-03, amending decision 32): the values the
 * manager tried become a patch that goes the chat's way — stored as a chat message, committed with
 * `commitChatPatch`, the terms written again, compliance and the generation limits checked again.
 * This file builds the patch and the plain list of what changes; it writes nothing.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import type { Patch } from '@betpromo/generation';
import { valueText } from '@/components/promotion/logic-words.ts';
import type { ApplyChange } from './apply-input.ts';
import { patchOf } from './apply-input.ts';
import type { KnobGroup } from './calculator-inputs.tsx';
import { knobLabel } from './calculator-inputs.tsx';

export const NOT_SET_BEFORE = 'not set';

export interface ApplyLine {
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

export interface ApplyPlan {
  /** What the server checks and applies: each change with the value it starts from. */
  readonly changes: readonly ApplyChange[];
  readonly patch: Patch;
  readonly lines: readonly ApplyLine[];
  /** What the line chat stores as the manager's message. */
  readonly message: string;
}

/** The tried values (`knob key → value`) as a patch and the changes in the screen's words. */
export function applyPlan(
  draft: ParsedPromotion,
  changes: Readonly<Record<string, number>>,
  groups: readonly KnobGroup[],
): ApplyPlan {
  const list: ApplyChange[] = [];
  const lines: ApplyLine[] = [];
  for (const group of groups) {
    for (const k of group.knobs) {
      const value = changes[k.key];
      if (value === undefined) continue;
      list.push({
        at: k.at,
        ...(k.level === undefined ? {} : { level: k.level }),
        field: k.field,
        value,
        ...(k.value === undefined ? {} : { from: k.value }),
      });
      const shown = (v: number) => valueText(k.field, v, draft.currency);
      lines.push({
        label: group.title === undefined ? knobLabel(k) : `${group.title} · ${knobLabel(k)}`,
        from: k.value === undefined ? NOT_SET_BEFORE : shown(k.value),
        to: shown(value),
      });
    }
  }
  const message = `Apply from the calculator: ${lines
    .map((l) => `${l.label} ${l.from} → ${l.to}`)
    .join('; ')}.`;
  return { changes: list, patch: patchOf(list), lines, message };
}
