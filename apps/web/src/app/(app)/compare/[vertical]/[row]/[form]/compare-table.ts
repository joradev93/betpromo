/**
 * The line's comparison table (owner request, 2026-12-03): every term of every promotion on the line
 * side by side. Rows are terms, in the order every promotion view shares (`field-order.ts`): how the
 * offer works, the whole offer, the values, then each level by number. Columns are promotions: the
 * draft, then the operator's, then each competitor's. A cell with no value is a term that promotion
 * does not state; nothing is filled in (CLAUDE.md rule 2).
 */
import { fieldLabel, valueText } from '@/components/promotion/logic-words.ts';
import type { Component, ParsedPromotion } from '@betpromo/domain';
import { COMPONENT_FIELD_NAMES, LOGIC_QUESTION_NAMES } from '@betpromo/domain';
import {
  KEY_COMPONENT_TERMS,
  KEY_OFFER_TERMS,
  OFFER_FIELDS,
} from '@/components/promotion/field-order.ts';
import { GAMES } from '@/components/promotion/promotion-layout.tsx';
import { gamesOnLine } from '@/data/line-view.ts';

/** One promotion in the table; only its components on the line count. */
import type { Trend } from '@/components/promotion/money-text.ts';

export interface CompareColumn {
  readonly id: string;
  readonly kind: 'draft' | 'you' | 'competitor';
  /** "Your draft", "You" or the competitor's domain. */
  readonly party: string;
  readonly promotion: ParsedPromotion;
  readonly onLine: readonly number[];
}

export interface CompareRow {
  readonly key: string;
  readonly section: 'why' | 'offer' | 'component' | 'level' | 'money';
  // 'money': rows of the calculator's table (money-table.ts), drawn by the same table.
  readonly label: string;
  /** A level's heading row: its cells are each promotion's condition for that level. */
  readonly heading?: true;
  /** One per column; undefined where that promotion does not state the term. */
  readonly cells: readonly (string | undefined)[];
  /** Money rows: how each value compares with the first column's (neutral arrows). */
  readonly trend?: readonly (Trend | undefined)[];
}

const ORDER: Readonly<Record<CompareColumn['kind'], number>> = {
  draft: 0,
  you: 1,
  competitor: 2,
};

/** The draft first, then your promotions, then each competitor's, each group in its own order. */
export function orderColumns(columns: readonly CompareColumn[]): CompareColumn[] {
  return [...columns].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
}

type Fields = Readonly<Record<string, unknown>>;

const partsOf = (c: CompareColumn): Component[] =>
  c.onLine.flatMap((i) =>
    c.promotion.components[i] === undefined ? [] : [c.promotion.components[i]],
  );

/** The distinct texts of several parts, joined; undefined when none states it. */
export function joined(texts: readonly (string | undefined)[]): string | undefined {
  const stated = [...new Set(texts.filter((t): t is string => t !== undefined))];
  return stated.length === 0 ? undefined : stated.join(' / ');
}

function componentCell(c: CompareColumn, field: string): string | undefined {
  return joined(
    partsOf(c).map((part) => {
      const value = (part as unknown as Fields)[field];
      return value === undefined ? undefined : valueText(field, value, c.promotion.currency);
    }),
  );
}

const levelsOf = (c: CompareColumn): readonly Fields[] =>
  (partsOf(c).find((p) => p.levels !== undefined)?.levels ?? []) as readonly Fields[];

export function compareRows(columns: readonly CompareColumn[]): CompareRow[] {
  const rows: CompareRow[] = [];

  for (const q of LOGIC_QUESTION_NAMES) {
    const cells = columns.map((c) =>
      joined(
        partsOf(c).map((p) => {
          const answer = p.logic[q];
          return answer === undefined ? undefined : valueText(`logic.${q}`, answer.value);
        }),
      ),
    );
    if (cells.some((v) => v !== undefined)) {
      rows.push({ key: `logic.${q}`, section: 'why', label: fieldLabel(`logic.${q}`), cells });
    }
  }
  rows.push({
    key: 'games',
    section: 'why',
    label: GAMES,
    cells: columns.map((c) => {
      const games = gamesOnLine(c.promotion, c.onLine);
      return games.length === 0 ? undefined : games.join(', ');
    }),
  });

  // A term one promotion states on the offer and another on its part (minimum deposit) is one
  // row, under the whole offer (user test 8: it showed twice, each marked as different).
  const both = new Set<string>(
    OFFER_FIELDS.filter((f) => (COMPONENT_FIELD_NAMES as readonly string[]).includes(f)),
  );
  for (const field of OFFER_FIELDS) {
    const cells = columns.map((c) => {
      const value = (c.promotion as unknown as Fields)[field];
      if (value !== undefined) return valueText(field, value, c.promotion.currency);
      return both.has(field) ? componentCell(c, field) : undefined;
    });
    if (cells.some((v) => v !== undefined) || KEY_OFFER_TERMS.includes(field)) {
      rows.push({ key: `offer.${field}`, section: 'offer', label: fieldLabel(field), cells });
    }
  }

  for (const field of COMPONENT_FIELD_NAMES) {
    // Games are shown with how the offer works; a value in levels shows under its level.
    if (field === 'eligible_games' || both.has(field)) continue;
    const cells = columns.map((c) => componentCell(c, field));
    if (cells.some((v) => v !== undefined) || KEY_COMPONENT_TERMS.includes(field)) {
      rows.push({ key: field, section: 'component', label: fieldLabel(field), cells });
    }
  }

  const count = Math.max(0, ...columns.map((c) => levelsOf(c).length));
  for (let i = 0; i < count; i += 1) {
    rows.push({
      key: `level.${String(i)}`,
      section: 'level',
      label: `Level ${String(i + 1)}`,
      heading: true,
      cells: columns.map((c) => {
        const condition = levelsOf(c)[i]?.['condition'];
        return typeof condition === 'string' ? condition : undefined;
      }),
    });
    for (const field of COMPONENT_FIELD_NAMES) {
      const cells = columns.map((c) => {
        const value = levelsOf(c)[i]?.[field];
        return value === undefined ? undefined : valueText(field, value, c.promotion.currency);
      });
      if (cells.some((v) => v !== undefined)) {
        rows.push({
          key: `level.${String(i)}.${field}`,
          section: 'level',
          label: fieldLabel(field),
          cells,
        });
      }
    }
  }
  return rows;
}
