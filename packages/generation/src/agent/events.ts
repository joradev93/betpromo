import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { Patch } from '../patch.ts';
import type { Reason } from '../types.ts';

/** What one visible chat step is doing. The screen turns the code into plain words. */
export type StepCode =
  | 'read'
  | 'think'
  | 'try_change'
  | 'check'
  | 'saved'
  | 'refused'
  | 'draft'
  /** Reading the operator's other promotions; `detail` names the one read in full. */
  | 'look_up'
  | 'write';

/** The three kinds of draft text the assistant can offer. A draft is never promotion content. */
export type DraftKind = 'headline' | 'copy' | 'terms';

/** One step of work shown in the chat. A step starts `active` and later repeats with `done`. */
export interface StepEvent {
  readonly type: 'step';
  readonly id: string;
  readonly code: StepCode;
  readonly detail?: string;
  readonly state: 'active' | 'done';
}

/**
 * A short notice shown next to the reply. `limit_near` and `limit_reached` carry the limit in
 * `detail`: `day` or `month`.
 */
export type NoticeKind =
  | 'limit_near'
  /** Before the turn: the limit is reached, so the rule-based chat answered instead. */
  | 'limit_reached'
  /** During the turn: the limit was reached before a model call, so the AI answer stopped there. */
  | 'limit_stopped'
  | 'simple_mode'
  | 'unknown_rule'
  | 'changed_meanwhile'
  | 'cut_short'
  /** The model declined to answer. Stored on the reply only; the stream sends `error refused`. */
  | 'refused'
  /**
   * The assistant asks the operator to approve a change; `detail` is the exact change in words.
   * The screen shows it as a confirmation card with Apply and Cancel buttons (owner, 2026-12-02).
   */
  | 'approval';

/** Everything the chat route streams to the browser. */
export type ChatStreamEvent =
  | StepEvent
  | { readonly type: 'thinking'; readonly delta: string }
  | { readonly type: 'text'; readonly delta: string }
  | { readonly type: 'draft'; readonly kind: DraftKind; readonly text: string }
  | {
      readonly type: 'change';
      readonly patch: Patch;
      readonly promotion: ParsedPromotion;
      readonly reasons: readonly Reason[];
      readonly report: ComplianceReport | undefined;
    }
  | { readonly type: 'notice'; readonly kind: NoticeKind; readonly detail?: string }
  | { readonly type: 'done' }
  | { readonly type: 'error'; readonly code: 'failed' | 'refused' | 'too_long' };
