/**
 * What the calculator's Apply sends to the server, checked before anything is written (owner
 * decision, 2026-12-03). Each change carries the value the calculator started from, so a draft that
 * changed meanwhile (a chat turn, another tab) is refused instead of overwritten.
 */
import { KNOB_FIELDS } from '@betpromo/economics';
import type { Patch } from '@betpromo/generation';
import { MAX_MESSAGE_LENGTH } from '@/lib/chat-limits.ts';

export interface ApplyChange {
  readonly at: number;
  readonly level?: number;
  readonly field: string;
  readonly value: number;
  /** The draft's value when the calculator opened; absent when the draft did not state it. */
  readonly from?: number;
}

export interface ApplyInput {
  readonly vertical: string;
  readonly row: string;
  readonly form: string;
  readonly draftId: string;
  readonly message: string;
  readonly changes: readonly ApplyChange[];
}

const index = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const amount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** The input when every part is well formed; undefined for anything else. */
export function parseApplyInput(raw: unknown): ApplyInput | undefined {
  const r = raw as Record<string, unknown> | null;
  if (r === null || typeof r !== 'object') return undefined;
  const { vertical, row, form, draftId, message, changes } = r;
  if (!text(vertical) || !text(row) || !text(form) || !text(draftId) || !text(message)) {
    return undefined;
  }
  if (message.length > MAX_MESSAGE_LENGTH) return undefined;
  if (!Array.isArray(changes) || changes.length === 0) return undefined;
  const fields: readonly string[] = KNOB_FIELDS;
  const parsed: ApplyChange[] = [];
  for (const c of changes as unknown[]) {
    const x = c as Record<string, unknown> | null;
    if (x === null || typeof x !== 'object') return undefined;
    if (!index(x['at']) || !amount(x['value'])) return undefined;
    if (typeof x['field'] !== 'string' || !fields.includes(x['field'])) return undefined;
    if (x['level'] !== undefined && !index(x['level'])) return undefined;
    if (x['from'] !== undefined && !amount(x['from'])) return undefined;
    parsed.push({
      at: x['at'],
      field: x['field'],
      value: x['value'],
      ...(x['level'] === undefined ? {} : { level: x['level'] as number }),
      ...(x['from'] === undefined ? {} : { from: x['from'] as number }),
    });
  }
  return { vertical, row, form, draftId, message: message.trim(), changes: parsed };
}

/** The changes as the chat's patch. */
export const patchOf = (changes: readonly ApplyChange[]): Patch => ({
  ops: changes.map((c) => ({
    op: 'set' as const,
    at: c.at,
    ...(c.level === undefined ? {} : { level: c.level }),
    field: c.field,
    value: c.value,
  })),
});

/** True when every change starts from the value the draft holds now. */
export function stillAsSeen(
  promotion: { readonly components: readonly unknown[] },
  changes: readonly ApplyChange[],
): boolean {
  return changes.every((c) => {
    const component = promotion.components[c.at] as Record<string, unknown> | undefined;
    const levels = component?.['levels'] as readonly Record<string, unknown>[] | undefined;
    const now = c.level === undefined ? component?.[c.field] : levels?.[c.level]?.[c.field];
    return now === c.from;
  });
}
