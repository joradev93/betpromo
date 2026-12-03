/**
 * What a saved chat change does to the screen (decision 32). Each `change` event of the stream
 * carries the promotion, its reasons and its compliance as stored after the change, so the screen
 * shows what was saved, never what the reply says. A turn may save several changes: what is set off
 * is every field the turn changed so far, and every rule whose outcome differs from where the turn
 * started. The reply is a chat message and nothing else: it never becomes the promotion's content,
 * on the server or on the screen.
 */
import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { ChatStreamEvent, PatchOp, Reason } from '@betpromo/generation';
import type { ChatMessage, ChatMessageStatus } from '@/data/generation-store.ts';
import { changedRules } from '../compliance-state.ts';
import type { LiveTurn } from './use-chat-stream.ts';
import { isStored, liveMessages } from './use-chat-stream.ts';

export interface Screen {
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  /** Undefined when there is no current result (not checked yet). */
  readonly report: ComplianceReport | undefined;
  readonly messages: readonly ChatMessage[];
}

/** What the last edit changed, so the screen can show it. */
export interface Highlight {
  /** Rule ids whose outcome changed. */
  readonly rules: readonly string[];
  /** `<at>:<field>` of every value the patch set or removed. */
  readonly fields: readonly string[];
}

export const fieldKey = (at: number | 'promotion', field: string, level?: number): string =>
  level === undefined ? `${String(at)}:${field}` : `${String(at)}:levels.${String(level)}.${field}`;

/**
 * The values one operation changed, for the highlight. A level change sets off every value of the
 * new levels (an added level is the last one of the stored promotion); a removed level has none.
 */
export function changedKeys(op: PatchOp, promotion: ParsedPromotion): string[] {
  if (op.op === 'set_levels') {
    return op.levels.flatMap((l, i) => Object.keys(l.values).map((f) => fieldKey(op.at, f, i)));
  }
  if (op.op === 'add_level') {
    const levels = (
      promotion.components[op.at] as unknown as Record<string, unknown> | undefined
    )?.['levels'];
    if (!Array.isArray(levels)) return [];
    return Object.keys(op.values).map((f) => fieldKey(op.at, f, levels.length - 1));
  }
  if (op.op === 'remove_level') return [];
  return [fieldKey(op.at, op.field, op.level)];
}

/** A saved change as the stream reports it. */
export type TurnChange = Pick<
  Extract<ChatStreamEvent, { type: 'change' }>,
  'patch' | 'promotion' | 'reasons' | 'report'
>;

/** Where the running turn started: its compliance then, and the fields it has changed so far. */
export interface TurnStart {
  readonly report: ComplianceReport | undefined;
  readonly fields: readonly string[];
}

/**
 * The screen after one saved change: the stored promotion, reasons and compliance; the chat is
 * left as it is. `start` is where the running turn began (by default, before this change).
 */
export function applyTurn(
  screen: Screen,
  change: TurnChange,
  start: TurnStart = { report: screen.report, fields: [] },
): { readonly screen: Screen; readonly highlight: Highlight } {
  const fields = change.patch.ops.flatMap((op) => changedKeys(op, change.promotion));
  return {
    screen: {
      promotion: change.promotion,
      reasons: change.reasons,
      report: change.report,
      messages: screen.messages,
    },
    highlight: {
      rules: changedRules(start.report, change.report),
      fields: [...new Set([...start.fields, ...fields])],
    },
  };
}

/**
 * The screen once a turn has ended: the stored promotion, reasons, compliance and chat, read again
 * (`stored`), so a change whose `change` event was lost (a stop, a broken stream) still shows and
 * no stale compliance result stays on screen (design brief §7a). Undefined `stored` (it could not
 * be read) keeps `current`.
 *
 * The chat did not change on the screen during the turn, so the stored messages of
 * `current.messages` are what was stored before it (shown-only messages of an earlier turn, with
 * `live-` ids, are not counted). The server stores the operator's message, then the reply; whatever of the two the
 * stored chat does not hold yet is shown from the live turn with status `keep`. A turn refused
 * before the stream (`keep` undefined) stored nothing and adds nothing.
 */
export function settleTurn(
  current: Screen,
  stored: Screen | undefined,
  turn: LiveTurn,
  keep: ChatMessageStatus | undefined,
  endedAt: number,
): Screen {
  const base = stored ?? current;
  const messages = settleMessages(current.messages, stored?.messages, turn, keep, endedAt);
  return messages === base.messages ? base : { ...base, messages };
}

/**
 * The chat once a turn has ended (the messages part of `settleTurn`, also used by the line page,
 * S10h): the stored chat read again, plus whatever of the operator's message and the reply it does
 * not hold yet, from the live turn with status `keep`.
 */
export function settleMessages(
  current: readonly ChatMessage[],
  stored: readonly ChatMessage[] | undefined,
  turn: LiveTurn,
  keep: ChatMessageStatus | undefined,
  endedAt: number,
): readonly ChatMessage[] {
  const base = stored ?? current;
  if (keep === undefined) return base;
  // Only stored messages count: a message an earlier turn showed from its live turn may never
  // have been stored, and it drops out with this read.
  const before = current.filter(isStored).length;
  const missing = before + 2 - base.filter(isStored).length;
  if (missing <= 0) return base;
  const [user, reply] = liveMessages(turn, keep, endedAt);
  return [...base, ...(missing === 1 ? [reply] : [user, reply])];
}
