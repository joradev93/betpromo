// Fetcher, queue and schedule (S08). The server-side request itself is S07's.
export {
  DNS_TIMEOUT_MS,
  MAX_RESPONSE_BYTES,
  defaultResolve,
  checkedAddresses,
  isPrivateAddress,
  isPrivateHost,
  nodeFetcher,
  privateResolution,
} from './fetch-resource.ts';
export type { CheckedHost, FetcherOptions, HostRefusal, Resolve } from './fetch-resource.ts';
export { EGRESS_KINDS, egressSchema, fetcherFor, parseEgress } from './egress.ts';
export type { Egress } from './egress.ts';
export { Pacer, REQUEST_SPACING_MS, fakeClock, pacedFetcher, realClock } from './pacer.ts';
export type { Clock } from './pacer.ts';
export { NIGHT_WINDOW, nightPlan } from './schedule.ts';
export type { PlannedScan } from './schedule.ts';
export { STALE_CLAIM_MS, claimDue, enqueueNight, finishJob, recoverStale } from './queue.ts';
export type { Job, JobOutcome } from './queue.ts';
export {
  deleteHealth,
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
export { IDLE_WAIT_MS, browserResult, playwrightLauncher } from './browser-fetcher.ts';
export { startEgressProxy } from './egress-proxy.ts';
export type { Dial, EgressProxy, EgressProxyOptions, Refusal } from './egress-proxy.ts';
export type { BrowserLauncher, BrowserSession } from './browser-fetcher.ts';
export { itemPage, parseKey, redirectReason } from './item-page.ts';
export { PARSER_SOURCES, parserVersion } from './parser-version.ts';
export type { ItemPageResult } from './item-page.ts';
export { listFailureOf, scanCompetitor } from './scan.ts';
export type {
  ListFailure,
  ResourceReport,
  ScanDeps,
  ScanEvent,
  ScanOutput,
  ScanReport,
  ScanTarget,
} from './scan.ts';
export { scanAndStore } from './scan-store.ts';
export type { StoreDeps, StoreOptions } from './scan-store.ts';
export { COMPETITOR_BUSY, CompetitorBusy, withCompetitorLock } from './lock.ts';
export { loadTargets, saveTarget } from './targets.ts';
export { runNight } from './night.ts';
export type { NightDeps, NightRun } from './night.ts';
export { ParseFailed, liveParser, parseReportBox } from './live-parser.ts';
