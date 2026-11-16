// Fetcher, queue and schedule (S08). The server-side request itself is S07's.
export { MAX_RESPONSE_BYTES, isPrivateHost, nodeFetcher } from './fetch-resource.ts';
export type { FetcherOptions } from './fetch-resource.ts';
export { EGRESS_KINDS, egressSchema, fetcherFor, parseEgress } from './egress.ts';
export type { Egress } from './egress.ts';
export { Pacer, REQUEST_SPACING_MS, fakeClock, pacedFetcher, realClock } from './pacer.ts';
export type { Clock } from './pacer.ts';
export { NIGHT_WINDOW, nightPlan } from './schedule.ts';
export type { PlannedScan } from './schedule.ts';
export { STALE_CLAIM_MS, claimDue, enqueueNight, finishJob, recoverStale } from './queue.ts';
export type { Job, JobOutcome } from './queue.ts';
export {
  effectiveTier,
  loadHealth,
  needsReconnaissance,
  nextHealth,
  resourceId,
  saveHealth,
} from './health.ts';
export type { HealthState, Outcome, ResourceHealth } from './health.ts';
export { DEMOTION, TierFetchers, fetchAt } from './tiers.ts';
export type { TierResult } from './tiers.ts';
export { playwrightLauncher } from './browser-fetcher.ts';
export type { BrowserLauncher, BrowserSession } from './browser-fetcher.ts';
export { itemPage } from './item-page.ts';
export type { ItemPageResult } from './item-page.ts';
export { scanCompetitor } from './scan.ts';
export type { ResourceReport, ScanDeps, ScanOutput, ScanReport, ScanTarget } from './scan.ts';
export { loadTargets, saveTarget } from './targets.ts';
export { runNight } from './night.ts';
export type { NightDeps, NightRun } from './night.ts';
export { liveParser } from './live-parser.ts';
