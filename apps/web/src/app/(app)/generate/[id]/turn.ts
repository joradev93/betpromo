/**
 * What one chat turn does to the screen (decision 32). The promotion, its reasons and its
 * compliance are always the stored ones the server read back after the turn, so a change made
 * meanwhile (another tab) shows too, even when this turn changed nothing. Only a turn with a
 * structured patch sets off what changed. The reply is a chat message and nothing else: it never
 * becomes the promotion's content, on the server or on the screen.
 */
import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { Reason } from '@betpromo/generation';
import type { ChatMessage } from '@/data/generation-store.ts';
import type { ChatResult } from '../actions.ts';
import { changedRules } from '../compliance-state.ts';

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

export const fieldKey = (at: number | 'promotion', field: string): string =>
  `${String(at)}:${field}`;

export function applyTurn(
  screen: Screen,
  result: Extract<ChatResult, { ok: true }>,
): { readonly screen: Screen; readonly highlight?: Highlight } {
  const stored: Screen = {
    promotion: result.promotion,
    reasons: result.reasons,
    report: result.report,
    messages: result.messages,
  };
  if (result.patch === undefined) return { screen: stored };
  return {
    screen: stored,
    highlight: {
      rules: changedRules(screen.report, result.report),
      fields: result.patch.ops.map((op) => fieldKey(op.at, op.field)),
    },
  };
}
