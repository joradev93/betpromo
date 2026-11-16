// Chrome MV3 extension (S07): reconnaissance of a competitor's promotions page.
export { assembleManifest } from './recon/assemble.ts';
export type { AssembleInput, AssembleResult } from './recon/assemble.ts';
export { LOG_FORBIDDEN, logLine } from './recon/log.ts';
export type { FailureReason, LogEvent } from './recon/log.ts';
export type { DomLink, ItemVisit, NetworkEntry, Observation } from './recon/observation.ts';
