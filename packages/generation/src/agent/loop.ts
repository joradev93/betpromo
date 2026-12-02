/**
 * The agent loop for one chat turn (S10g, spec §3–§6a). It calls the model through the
 * `ChatModel` port, forwards what streams, runs the tools, saves each accepted change through
 * `hooks.commit` and, at the end, checks the reply for rule ids the model made up.
 *
 * The only write to a promotion is a validated `Patch` passed to `hooks.commit` (decision 32). The
 * reply text, the reasoning summary and drafts are never promotion content.
 */
import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { Patch, PatchOp } from '../patch.ts';
import { touched } from '../patch.ts';
import type { ComplianceContext, Reason } from '../types.ts';
import type { ChatTurnFacts, HistoryMessage } from './context.ts';
import { buildMessages } from './context.ts';
import type { ChatStreamEvent, DraftKind, NoticeKind, StepCode } from './events.ts';
import { unknownRuleIds } from './honesty.ts';
import type { LibraryPromotion, PromotionLibrary } from './library.ts';
import { listText, promotionText } from './library.ts';
import type {
  ChatModel,
  ChatUsage,
  ModelCall,
  ModelEvent,
  ModelMessage,
  PartialUsage,
  SystemBlock,
} from './model.ts';
import { StoppedCallError } from './model.ts';
import { CHAT_TOOLS, TOOL_NAMES, outcomeText, parseToolInput, tryPatch } from './tools.ts';

/** At most this many model calls in one turn (spec §3). */
export const MAX_MODEL_CALLS = 6;

/** What saving one change returned: the stored promotion, or why it was not saved. */
export type CommitResult =
  | {
      readonly ok: true;
      readonly version: number;
      readonly promotion: ParsedPromotion;
      readonly reasons: readonly Reason[];
      readonly report: ComplianceReport | undefined;
    }
  | {
      readonly ok: false;
      readonly reason: 'changed_meanwhile' | 'invalid';
      readonly message: string;
    };

/** What the caller wires the loop to: the stream, the spend limit and the store. */
export interface AgentHooks {
  emit(event: ChatStreamEvent): void;
  /** Reserve the call's worst case; 'limit' ends the turn before the call (`limit_stopped`). */
  beforeCall(call: ModelCall): Promise<'go' | 'limit'>;
  /**
   * Settle the reservation with the reply's usage (passed on unchanged, so a fallback's
   * `iterations` can be priced), or as `failed`. `status` is the HTTP status of an API error
   * answer, when the thrown error carried a numeric one. `partial` is the usage so far of a call
   * that was stopped part way, when the model knew it.
   */
  afterCall(
    result:
      | { readonly usage: ChatUsage; readonly model: string }
      | {
          readonly failed: true;
          readonly error: string;
          readonly status?: number;
          readonly partial?: PartialUsage;
        },
  ): Promise<void>;
  commit(patch: Patch, expectedVersion: number): Promise<CommitResult>;
}

export interface AgentTurnInput {
  readonly message: string;
  readonly facts: ChatTurnFacts;
  /** The promotion version the turn starts from. */
  readonly version: number;
  readonly system: readonly SystemBlock[];
  readonly history: readonly HistoryMessage[];
  readonly compliance: ComplianceContext;
  /**
   * The rule ids the model was given: the workspace rules and the ids in the current report
   * (`visibleRuleIds`). With the ids of this turn's tool results, they are the only ids the reply
   * may name; any other id gets an `unknown_rule` notice, even when the ruleset holds it.
   */
  readonly knownRuleIds: readonly string[];
  /** The operator's other promotions, read only when the model looks them up (spec §3a). */
  readonly library: PromotionLibrary;
  readonly signal?: AbortSignal;
}

export interface AgentTurnResult {
  readonly text: string;
  readonly thinking: string;
  readonly steps: readonly { code: StepCode; detail?: string }[];
  readonly drafts: readonly { kind: DraftKind; text: string }[];
  readonly notices: readonly { kind: NoticeKind; detail?: string }[];
  /** The ops of every committed change, in order. Absent when nothing was saved. */
  readonly patch?: Patch;
  readonly status: 'complete' | 'stopped' | 'failed';
  /** The model of the last finished reply. */
  readonly model?: string;
}

type EndEvent = Extract<ModelEvent, { type: 'end' }>;
type ToolUse = EndEvent['toolUses'][number];

interface ToolResult {
  readonly type: 'tool_result';
  readonly tool_use_id: string;
  readonly content: string;
  readonly is_error?: true;
}

const ok = (id: string, content: string): ToolResult => ({
  type: 'tool_result',
  tool_use_id: id,
  content,
});
const refused = (id: string, content: string): ToolResult => ({
  type: 'tool_result',
  tool_use_id: id,
  content,
  is_error: true,
});

const DRAFT_SHOWN = 'Shown to the operator as a draft. Nothing was changed.';
const LIBRARY_FAILED =
  "The operator's other promotions could not be read just now. Say so; do not guess them.";

/** A blank line between the parts of a reply that come from different model calls. */
const SEPARATOR = '\n\n';

/** The numeric `status` of a thrown error (an API error answer carries its HTTP status). */
function httpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined;
  const { status } = error;
  return typeof status === 'number' && Number.isInteger(status) ? status : undefined;
}

/** Runs one chat turn. It never throws for a model failure: the result says how the turn ended. */
export async function streamChatTurn(
  input: AgentTurnInput,
  model: ChatModel,
  hooks: AgentHooks,
): Promise<AgentTurnResult> {
  const { compliance, signal } = input;
  const aborted = (): boolean => signal?.aborted === true;

  let text = '';
  let thinking = '';
  const steps: { code: StepCode; detail?: string }[] = [];
  const drafts: { kind: DraftKind; text: string }[] = [];
  const notices: { kind: NoticeKind; detail?: string }[] = [];
  const ops: PatchOp[] = [];
  let status: AgentTurnResult['status'] = 'complete';
  let lastModel: string | undefined;

  // Steps: each has a unique id, starts `active` and ends `done` exactly once.
  const open = new Map<string, { code: StepCode; detail?: string }>();
  const startStep = (code: StepCode, detail?: string): string => {
    const id = `s${String(steps.length + 1)}`;
    const step = { code, ...(detail === undefined ? {} : { detail }) };
    steps.push(step);
    open.set(id, step);
    hooks.emit({ type: 'step', id, ...step, state: 'active' });
    return id;
  };
  const endStep = (id: string | undefined): void => {
    const step = id === undefined ? undefined : open.get(id);
    if (id === undefined || step === undefined) return;
    open.delete(id);
    hooks.emit({ type: 'step', id, ...step, state: 'done' });
  };
  const flashStep = (code: StepCode, detail?: string): void => {
    endStep(startStep(code, detail));
  };
  const notice = (kind: NoticeKind, detail?: string): void => {
    const n = { kind, ...(detail === undefined ? {} : { detail }) };
    notices.push(n);
    hooks.emit({ type: 'notice', ...n });
  };

  // The rule ids the model may name: those it was given, plus those its tool results named.
  const known = new Set(input.knownRuleIds);

  // Read once a turn, on the first lookup; a failed read is tried again on the next lookup.
  let library: Promise<readonly LibraryPromotion[]> | undefined;
  const libraryEntries = (): Promise<readonly LibraryPromotion[]> => {
    library ??= input.library.load().catch((error: unknown) => {
      library = undefined;
      throw error;
    });
    return library;
  };

  /** Runs `list_promotions` or `get_promotion`. Reads only; a failure is told to the model. */
  async function lookUp(
    id: string,
    tool:
      | { tool: 'list_promotions'; source: 'all' | 'own' | 'generated' }
      | { tool: 'get_promotion'; ref: string },
  ): Promise<ToolResult> {
    const step = tool.tool === 'list_promotions' ? startStep('look_up') : undefined;
    let entries: readonly LibraryPromotion[];
    try {
      entries = await libraryEntries();
    } catch {
      endStep(step);
      if (tool.tool === 'get_promotion') flashStep('look_up');
      return refused(id, LIBRARY_FAILED);
    }
    if (tool.tool === 'list_promotions') {
      endStep(step);
      return ok(id, listText(entries, tool.source));
    }
    const entry = entries.find((e) => e.ref === tool.ref);
    flashStep('look_up', entry?.promotion.name);
    const text = promotionText(entries, tool.ref);
    return text === undefined
      ? refused(
          id,
          `There is no promotion with the ref ${tool.ref}. Use a ref that list_promotions gave.`,
        )
      : ok(id, text);
  }

  let working = {
    promotion: input.facts.promotion,
    reasons: input.facts.reasons,
    version: input.version,
  };

  /**
   * Streams one reply: forwards deltas, opens and closes `think` and `write`, returns the end.
   * `thinkStep` is already open for a call after the first, so a step is active while the model
   * has not answered yet.
   */
  async function streamReply(
    call: ModelCall,
    readStep: string,
    openThink: string | undefined,
  ): Promise<EndEvent> {
    let thinkStep = openThink;
    let writeStep: string | undefined;
    let thought = false;
    for await (const event of model.stream(call)) {
      endStep(readStep);
      if (event.type === 'thinking') {
        let delta = event.delta;
        if (!thought && writeStep === undefined) {
          thought = true;
          thinkStep ??= startStep('think');
          if (thinking !== '') delta = SEPARATOR + delta;
        }
        thinking += delta;
        hooks.emit({ type: 'thinking', delta });
      } else if (event.type === 'text') {
        let delta = event.delta;
        if (writeStep === undefined) {
          endStep(thinkStep);
          writeStep = startStep('write');
          if (text !== '') delta = SEPARATOR + delta;
        }
        text += delta;
        hooks.emit({ type: 'text', delta });
      } else {
        endStep(thinkStep);
        endStep(writeStep);
        return event;
      }
    }
    throw new Error('The model reply ended without an end event.');
  }

  /** Runs one tool use and returns what the model reads back. */
  async function runTool(use: ToolUse): Promise<ToolResult> {
    const parsed = parseToolInput(use.name, use.input);
    if (!parsed.ok) {
      if (use.name === TOOL_NAMES.propose) flashStep('refused');
      return refused(use.id, parsed.message);
    }
    const tool = parsed.value;
    if (tool.tool === 'draft_text') {
      drafts.push({ kind: tool.kind, text: tool.text });
      hooks.emit({ type: 'draft', kind: tool.kind, text: tool.text });
      flashStep('draft', tool.kind);
      return ok(use.id, DRAFT_SHOWN);
    }
    if (tool.tool === 'list_promotions' || tool.tool === 'get_promotion')
      return lookUp(use.id, tool);
    const before = working;
    const trialStep = startStep(
      tool.tool === 'propose_change' ? 'try_change' : 'check',
      touched(tool.patch).join(', '),
    );
    const trial = await tryPatch(before.promotion, before.reasons, tool.patch, compliance);
    if (trial.ok) for (const r of trial.report.results) known.add(r.rule_id);
    if (tool.tool === 'check_change') {
      endStep(trialStep);
      return trial.ok
        ? ok(use.id, outcomeText(before.promotion, trial, compliance, false))
        : refused(use.id, trial.message);
    }
    if (!trial.ok) {
      endStep(trialStep);
      flashStep('refused');
      return refused(use.id, trial.message);
    }
    // The try step stays active until the store has answered.
    const saved = await hooks.commit(tool.patch, before.version);
    endStep(trialStep);
    if (!saved.ok) {
      // One notice per turn is enough; the model is told every time.
      if (
        saved.reason === 'changed_meanwhile' &&
        !notices.some((x) => x.kind === 'changed_meanwhile')
      )
        notice('changed_meanwhile');
      flashStep('refused');
      return refused(use.id, saved.message);
    }
    hooks.emit({
      type: 'change',
      patch: tool.patch,
      promotion: saved.promotion,
      reasons: saved.reasons,
      report: saved.report,
    });
    flashStep('saved');
    ops.push(...tool.patch.ops);
    working = { promotion: saved.promotion, reasons: saved.reasons, version: saved.version };
    return ok(use.id, outcomeText(before.promotion, trial, compliance, true));
  }

  const readStep = startStep('read');
  const messages: ModelMessage[] = buildMessages(input.history, input.facts, input.message);
  let inFlight = false;
  try {
    for (let n = 0; n < MAX_MODEL_CALLS; n += 1) {
      if (aborted()) {
        status = 'stopped';
        break;
      }
      const call: ModelCall = {
        system: input.system,
        messages: [...messages],
        tools: CHAT_TOOLS,
        ...(signal === undefined ? {} : { signal }),
      };
      if ((await hooks.beforeCall(call)) === 'limit') {
        notice('limit_stopped');
        break;
      }
      inFlight = true;
      const end = await streamReply(call, readStep, n === 0 ? undefined : startStep('think'));
      inFlight = false;
      await hooks.afterCall({ usage: end.usage, model: end.model });
      lastModel = end.model;
      if (aborted()) {
        status = 'stopped';
        break;
      }
      if (end.stop === 'refusal') {
        hooks.emit({ type: 'error', code: 'refused' });
        // Stored with the reply, so a reload says why it is empty; not sent as a notice event.
        notices.push({ kind: 'refused' });
        break;
      }
      if (end.stop === 'max_tokens') {
        notice('cut_short');
        break;
      }
      if (end.stop !== 'tool_use' || end.toolUses.length === 0) break;
      const results: ToolResult[] = [];
      for (const use of end.toolUses) {
        if (aborted()) break;
        results.push(await runTool(use));
      }
      if (aborted()) {
        status = 'stopped';
        break;
      }
      // The assistant content goes back unchanged (thinking blocks included), then all results.
      messages.push({ role: 'assistant', content: end.content });
      messages.push({ role: 'user', content: results });
      // The last allowed reply asked for more work that no call will report: say it was cut short.
      if (n === MAX_MODEL_CALLS - 1) notice('cut_short');
    }
  } catch (error) {
    const stopped = aborted();
    if (inFlight) {
      // 'aborted' only when the error is the stop itself; a real failure keeps its own message.
      const isAbort =
        stopped &&
        (error === signal?.reason || (error instanceof Error && /abort/i.test(error.name)));
      const httpCode = httpStatus(error);
      // A stop after the reply started: the model says what the call used so far.
      const partial = isAbort && error instanceof StoppedCallError ? error.partial : undefined;
      await hooks.afterCall({
        failed: true,
        error: isAbort ? 'aborted' : error instanceof Error ? error.message : String(error),
        ...(httpCode === undefined ? {} : { status: httpCode }),
        ...(partial === undefined ? {} : { partial }),
      });
    }
    if (stopped) {
      status = 'stopped';
    } else {
      status = 'failed';
      hooks.emit({ type: 'error', code: 'failed' });
    }
  }
  for (const id of [...open.keys()]) endStep(id);

  // Honesty (spec §6a): every rule id the model named must be one it was shown.
  const said = [text, thinking, ...drafts.map((d) => d.text)].join('\n');
  for (const id of unknownRuleIds(said, known)) notice('unknown_rule', id);

  return {
    text,
    thinking,
    steps,
    drafts,
    notices,
    ...(ops.length === 0 ? {} : { patch: { ops } }),
    status,
    ...(lastModel === undefined ? {} : { model: lastModel }),
  };
}
