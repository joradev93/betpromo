// Matching ladder and diff engine (S04, docs/promotion-identity.md).
export { normaliseUrl, promoCodes } from './anchors.ts';
export { combinePages } from './combine.ts';
export type { ResolvedPage } from './combine.ts';
export { matchComponents } from './components.ts';
export { PROMOTION_FIELDS, diffPair } from './diff.ts';
export { applyScan, confirmMatch, emptyState, rejectMatch, scanObservations } from './engine.ts';
export { matchPromotions } from './match.ts';
export type { MatchOutcome, MatchPair } from './match.ts';
export { nameTokens, normaliseName } from './normalise.ts';
export { endpointTextHash, pageTextHash, stripVolatile } from './page-hash.ts';
export { componentKey, signatureOf } from './signature.ts';
export { inTransaction, loadState, saveState, writeState } from './store.ts';
export { PROVISIONAL_AT, SAME_AT, passesGate, similarity } from './similarity.ts';
export { stableStringify } from './stable-json.ts';
export type * from './types.ts';
