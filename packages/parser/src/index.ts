// Extraction, no UI. The real parser arrives in S03.
import type { ParsedPromotion } from '@betpromo/domain';

export interface Page {
  readonly html: string;
  readonly url: string;
}

/** Reads one page and returns every promotion it states. */
export type Parser = (page: Page) => Promise<ParsedPromotion[]>;

/** S01 placeholder: finds nothing. Proves the scorecard measures, not that parsing works. */
export const stubParser: Parser = () => Promise.resolve([]);

export {
  normaliseSpace,
  pageTitle,
  reduceHtml,
  reductionStats,
  inPageOrder,
  untraceableLines,
} from './reduce.ts';
export { NEVER_WRITTEN_FIELDS, buildInstructions, instructionsHash } from './instructions.ts';
export { NOT_STATED, outputJsonSchema } from './output-schema.ts';
export type { ModelAnswer, ModelPromotion } from './output-schema.ts';
export { BOUNDARY_EXAMPLES, RULES } from './rules.ts';
export { checkBuilt, gate, toDomainInput } from './gate.ts';
export type { BuiltCheck, GateResult, GateResultOf, Rejected } from './gate.ts';
export { halve, headingBlocks, mergePromotions, splitAtHeadings } from './chunk.ts';
export {
  CONSENSUS_FIELDS,
  ITEM_PASSES,
  MAX_OUTPUT_TOKENS,
  extractPromotions,
  listPromotions,
  userMessage,
} from './extract.ts';
export { type ConsensusFields, consensus } from './consensus.ts';
export { LIST_RULES, buildListInstructions, listGate, listOutputJsonSchema } from './list-mode.ts';
export type { ExtractDeps, PageInput, ParseReport } from './extract.ts';
export type { ModelClient, ModelReply, ModelRequest, Usage } from './model-client.ts';
export { batchingClient } from './model-client.ts';
export type { BatchItem, BatchRunner } from './model-client.ts';
export { anthropicBatchRunner, anthropicClient, batchParams, buildParams } from './anthropic.ts';
export type { AdapterOptions, Effort } from './anthropic.ts';
export { ENDPOINT_MAPS, endpointText, listEndpoint, mapEndpoint } from './endpoint.ts';
export type { EndpointMap, EndpointReport, MappedItem } from './endpoint.ts';
