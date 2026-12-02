// Generation and scoped chat (S09): deterministic counter-promotions, typed patches, compliance on
// every edit. Pure: no database, no network, no model.
export {
  MAX_COUNT,
  STARTERS,
  generate,
  generateLine,
  parseSettings,
  parseTargetLine,
} from './generate.ts';

export {
  LIMIT_LABEL,
  MAX_REPAIR_ROUNDS,
  applyLimits,
  removedWords,
  repairDraft,
  ruleName,
} from './repair.ts';
export type { Fill, Filler } from './repair.ts';

export { draftFromBase } from './base-draft.ts';
export type { BaseDraftInput } from './base-draft.ts';
export { MAX_FREE_SPINS, generationLimitsSchema, limitConflicts, parseLimits } from './limits.ts';
export type { LimitConflict } from './limits.ts';

export {
  DIRECTED_FIELDS,
  DIRECTION,
  STEP_PERCENT,
  aggressiveValue,
  bestValue,
  conservativeValue,
} from './stance.ts';
export type { DirectedField } from './stance.ts';

export { LOGIC_PHRASE, finalize, renderTerms, scrub, toDraft } from './render.ts';
export type { Draft, DraftComponent, FinalizeOptions } from './render.ts';

export {
  PATCHABLE_COMPONENT_FIELDS,
  PATCHABLE_PROMOTION_FIELDS,
  applyPatch,
  patchSchema,
  touched,
} from './patch.ts';
export type { Patch, PatchOp } from './patch.ts';

export {
  HELP_REPLY,
  SYNONYMS,
  chatTurn,
  checkGenerated,
  complianceLine,
  deterministicInterpreter,
  draftCopy,
  recordEdits,
} from './chat.ts';
export type {
  ChatContext,
  ChatInterpreter,
  ChatTurn,
  ChatTurnInput,
  Intent,
  Interpretation,
} from './chat.ts';

export type {
  At,
  CompetitorInput,
  CompetitorPromotion,
  ComplianceContext,
  GeneratedPromotion,
  GenerationInput,
  GenerationLimits,
  GenerationSettings,
  LimitKey,
  BaseRef,
  Origin,
  Reason,
  RepairedTemplate,
  SourceValue,
  Stance,
  TargetLine,
  ValueRule,
} from './types.ts';

export type {
  ChatStreamEvent,
  DraftKind,
  NoticeKind,
  StepCode,
  StepEvent,
} from './agent/events.ts';
export type {
  ChatModel,
  ChatUsage,
  ModelCall,
  ModelEvent,
  ModelMessage,
  PartialUsage,
  StopReason,
  SystemBlock,
  ToolDefinition,
  UsageIteration,
} from './agent/model.ts';
export { StoppedCallError } from './agent/model.ts';
export { E2E_CHAT_SCRIPT, e2eChatModel, scriptedChatModel } from './agent/fake-model.ts';
export { CHAT_TOOLS, tryPatch } from './agent/tools.ts';
export { buildSystem, sameLineOffers, visibleRuleIds } from './agent/context.ts';
export type {
  ChatTurnFacts,
  ChatWorkspace,
  CompetitorOffer,
  HistoryMessage,
} from './agent/context.ts';
export { unknownRuleIds } from './agent/honesty.ts';
export { inActiveVerticals } from './agent/library.ts';
export type { LibraryPromotion, LibrarySource, PromotionLibrary } from './agent/library.ts';
export type { ScriptedReply } from './agent/fake-model.ts';
export { MAX_MODEL_CALLS, streamChatTurn } from './agent/loop.ts';
export type { AgentHooks, AgentTurnInput, AgentTurnResult, CommitResult } from './agent/loop.ts';
