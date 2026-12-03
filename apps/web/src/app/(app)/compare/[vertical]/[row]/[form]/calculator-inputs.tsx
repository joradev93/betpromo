'use client';

/** The calculator's inputs and how they are read (S10i, owner request after user test 6). */

import { fieldLabel } from '@betpromo/alert/format';
import type { ParsedPromotion } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
import { estimatePromotion, perPlayer } from '@betpromo/economics';
import type { Knob, Range } from '@betpromo/economics';
import type { ReactNode } from 'react';
import { INPUT_CLASS } from '@/app/(onboarding)/onboarding/fields.tsx';
import { levelTitle } from '@/components/promotion/promotion-layout.tsx';
import { WHAT_IF_INVALID } from './copy.ts';

export const LABEL = 'text-sm text-tertiary';

/** A typed number, or why it cannot be used. Empty means "not tried". */
export function parsed(text: string): number | 'invalid' | undefined {
  if (text.trim() === '') return undefined;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : 'invalid';
}

/**
 * The tried values, and the inputs that stop the estimate: a stated term left empty, or a value that
 * is not a number of 0 or more. While any input has a problem, no figure is shown (user test 6: the
 * numbers must match the inputs on screen).
 */
export function readInputs(
  knobs: readonly Knob[],
  texts: Readonly<Record<string, string>>,
): {
  readonly changes: Record<string, number>;
  readonly problems: Record<string, 'empty' | 'invalid'>;
} {
  const changes: Record<string, number> = {};
  const problems: Record<string, 'empty' | 'invalid'> = {};
  for (const k of knobs) {
    const v = parsed(texts[k.key] ?? '');
    if (v === 'invalid') problems[k.key] = 'invalid';
    else if (v === undefined && k.value !== undefined) problems[k.key] = 'empty';
    else if (v !== undefined && v !== k.value) changes[k.key] = v;
  }
  return { changes, problems };
}

/**
 * Which of the panel's own inputs change anything for this offer (user test 6: RTP and Players did
 * nothing on a tournament). RTP: something is wagered or spun. Players and take-up: some part has a
 * value per player. Average deposit: a deposit match.
 */
export function panelNeeds(promotion: ParsedPromotion): {
  readonly rtp: boolean;
  readonly players: boolean;
  readonly deposit: boolean;
} {
  const parts = estimatePromotion(promotion);
  const estimates = parts.flatMap((p) => [
    ...(p.estimate === undefined ? [] : [p.estimate]),
    ...p.levels.map((l) => l.estimate),
  ]);
  const rtp = estimates.some(
    (e) =>
      e.kind === 'estimate' &&
      e.assumptions.some((a) => a.id === 'rtp_range' || a.id === 'rtp_exact'),
  );
  const players = parts.some(
    (p) =>
      perPlayer(p) !== undefined ||
      p.levels.some((l) =>
        l.estimate.kind === 'estimate'
          ? l.estimate.figures.some((f) => f.id.startsWith('value_'))
          : false,
      ),
  );
  const deposit = promotion.components.some((c) => {
    if (rowOf(c.logic) !== 'deposit_offer') return false;
    const f = c as unknown as Readonly<Record<string, unknown>>;
    return (
      f['match_percent'] !== undefined ||
      f['deposits_covered'] !== undefined ||
      (c.levels ?? []).some((l) => {
        const lf = l as unknown as Readonly<Record<string, unknown>>;
        return lf['match_percent'] !== undefined || lf['deposits_covered'] !== undefined;
      })
    );
  });
  return { rtp, players, deposit };
}

/**
 * The RTP range typed in percent (owner request, 2026-12-03: one range, preset to the typical one,
 * that the manager can change; equal ends mean one exact RTP). Each end from 1 to 99.9, low first.
 */
export function readRtp(lowText: string, highText: string): Range | 'invalid' {
  const low = parsed(lowText);
  const high = parsed(highText);
  const ok = (n: number | 'invalid' | undefined): n is number =>
    typeof n === 'number' && n >= 1 && n <= 99.9;
  if (!ok(low) || !ok(high) || low > high) return 'invalid';
  return { low: low / 100, high: high / 100 };
}

/** A take-up share typed as a percent, 0–100. */
export function share(text: string): number | 'invalid' | undefined {
  const v = parsed(text);
  return typeof v === 'number' && v > 100 ? 'invalid' : v;
}

export function Field({
  id,
  label,
  value,
  invalid,
  onChange,
  step = 'any',
  info,
  disabled = false,
  placeholder,
}: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly invalid: boolean;
  readonly onChange: (value: string) => void;
  readonly step?: string;
  /** The field's info tooltip. */
  readonly info?: ReactNode;
  readonly disabled?: boolean;
  readonly placeholder?: string;
}) {
  return (
    <>
      <span className="inline-flex items-center gap-1">
        <label htmlFor={id} className={LABEL}>
          {label}
        </label>
        {info}
      </span>
      <div className="grid gap-1">
        <input
          id={id}
          data-testid={id}
          type="number"
          min={0}
          step={step}
          inputMode="decimal"
          value={value}
          aria-invalid={invalid}
          disabled={disabled}
          {...(placeholder === undefined ? {} : { placeholder })}
          onChange={(e) => onChange(e.target.value)}
          className={`${INPUT_CLASS} w-40 disabled:opacity-60`}
        />
        {invalid ? <p className="text-xs text-danger">{WHAT_IF_INVALID}</p> : null}
      </div>
    </>
  );
}

/** A field's short label: the card it sits in already says which part and level. */
export const knobLabel = (k: Knob): string => fieldLabel(k.field);

export interface KnobGroup {
  readonly key: string;
  /** "Level 1 · First deposit"; the part's number and kind only when the draft has several parts. */
  readonly title?: string;
  readonly knobs: readonly Knob[];
}

/**
 * The draft's fields in cards (owner request, 2026-12-03): one card per level, headed by the level
 * and its condition; the part's own fields in a card of their own ("All levels" when it also has
 * levels). The part number shows only when the draft has more than one part.
 */
export function knobGroups(knobs: readonly Knob[], promotion: ParsedPromotion): KnobGroup[] {
  const many = promotion.components.length > 1;
  const groups: { key: string; at: number; level?: number; knobs: Knob[] }[] = [];
  for (const k of knobs) {
    const key = `${String(k.at)}.${k.level === undefined ? '' : String(k.level)}`;
    const found = groups.find((g) => g.key === key);
    if (found === undefined) {
      groups.push({
        key,
        at: k.at,
        ...(k.level === undefined ? {} : { level: k.level }),
        knobs: [k],
      });
    } else found.knobs.push(k);
  }
  return groups.map((g) => {
    const component = promotion.components[g.at];
    const part =
      many && component !== undefined
        ? `${String(g.at + 1)}. ${ROW_NAMES[rowOf(component.logic)]}`
        : undefined;
    const hasLevels = groups.some((o) => o.at === g.at && o.level !== undefined);
    const own = g.level === undefined ? (hasLevels ? 'All levels' : undefined) : undefined;
    const condition = g.level === undefined ? undefined : component?.levels?.[g.level]?.condition;
    const level = g.level === undefined ? undefined : levelTitle(g.level, condition ?? '');
    const title = [part, own ?? level].filter((t): t is string => t !== undefined).join(' · ');
    return { key: g.key, ...(title === '' ? {} : { title }), knobs: g.knobs };
  });
}

export const startText = (knobs: readonly Knob[]): Record<string, string> =>
  Object.fromEntries(knobs.map((k) => [k.key, k.value === undefined ? '' : String(k.value)]));
