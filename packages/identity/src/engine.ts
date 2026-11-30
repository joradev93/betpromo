/**
 * The identity engine (decisions 38–40, docs/promotion-identity.md). Pure: the stored state and
 * one scan in, the new state, the diff items and the provisional matches out. Time comes only
 * from the scan and ids only from `newId`, so the same input always gives the same output.
 */
import type { PromotionRecord } from '@betpromo/domain';
import { combinePages, uniqueAnchors } from './combine.ts';
import type { ResolvedPage } from './combine.ts';
import { diffPair } from './diff.ts';
import { byRecordOrder, matchPromotions } from './match.ts';
import { signatureOf } from './signature.ts';
import type {
  CompetitorState,
  DiffItem,
  Observation,
  PageState,
  ProvisionalMatch,
  Scan,
  ScanResult,
} from './types.ts';

export function emptyState(competitorId: string): CompetitorState {
  return { competitor_id: competitorId, promotions: [], pages: [] };
}

export function applyScan(state: CompetitorState, scan: Scan, newId: () => string): ScanResult {
  if (scan.competitor_id !== state.competitor_id) {
    throw new Error(`scan of ${scan.competitor_id} applied to the state of ${state.competitor_id}`);
  }
  const pages = resolvePages(state, scan);
  const observations = scanObservations(state, scan);
  const outcome = matchPromotions(state.promotions, observations);

  const records: PromotionRecord[] = [];
  const placed: { position: number; items: DiffItem[] }[] = [];
  const provisional: ProvisionalMatch[] = [];

  for (const pair of outcome.pairs) {
    placed.push({ position: pair.obs.position, items: diffPair(pair.record, pair.obs) });
    const updated = seenAgain(pair.record, pair.obs, scan.scanned_at);
    // The first open question is kept until it is answered; the alert never waits on it.
    records.push(
      pair.provisional && pair.record.provisional === undefined
        ? {
            ...updated,
            provisional: {
              signature: signatureOf(pair.obs),
              previous: withoutQuestion(pair.record),
            },
          }
        : updated,
    );
    if (pair.provisional) {
      provisional.push({
        promotion_id: pair.record.id,
        signature: signatureOf(pair.obs),
        score: Math.round((pair.score ?? 0) * 1000) / 1000,
      });
    }
  }
  for (const obs of outcome.unmatchedObs) {
    const record = firstSight(newId(), state.competitor_id, obs, scan.scanned_at);
    records.push(record);
    placed.push({
      position: obs.position,
      items: [{ kind: 'new', promotion_id: record.id, name: record.name }],
    });
  }
  const expired: DiffItem[] = [];
  for (const record of outcome.unmatchedRecords) {
    // Decision 39: only a complete scan removes, and only on the second absence in a row.
    if (!scan.complete) records.push(record);
    else if (record.status === 'active') records.push({ ...record, status: 'pending_removal' });
    else expired.push({ kind: 'expired', promotion_id: record.id, name: record.name });
  }

  placed.sort((a, b) => a.position - b.position);
  return {
    state: {
      competitor_id: state.competitor_id,
      promotions: records.sort(byRecordOrder),
      pages: pageStates(state, scan, pages),
    },
    diffs: [...placed.flatMap((p) => p.items), ...expired],
    provisional,
  };
}

/** The promotions a scan states, after each list card and its own page are joined. */
export function scanObservations(state: CompetitorState, scan: Scan): Observation[] {
  return combinePages(resolvePages(state, scan));
}

/** D11: a page sent without observations reuses the stored ones, if its text hash is unchanged. */
function resolvePages(state: CompetitorState, scan: Scan): ResolvedPage[] {
  return scan.pages.map((page) => {
    if (page.observations !== undefined) return { ...page, observations: page.observations };
    const stored = state.pages.find((p) => p.url === page.url && p.text_hash === page.text_hash);
    if (stored === undefined) {
      throw new Error(
        `page ${page.url}: no observations and no stored page with hash ${page.text_hash}`,
      );
    }
    return { url: page.url, kind: page.kind, observations: stored.observations };
  });
}

/** The pages of this scan; an incomplete scan also keeps the stored pages it did not reach. */
function pageStates(
  state: CompetitorState,
  scan: Scan,
  pages: readonly ResolvedPage[],
): PageState[] {
  const scanned: PageState[] = pages.map((p, i) => ({
    url: p.url,
    text_hash: scan.pages[i]?.text_hash ?? '',
    observations: p.observations,
  }));
  if (scan.complete) return scanned;
  const kept = state.pages.filter((p) => !scanned.some((s) => s.url === p.url));
  return [...scanned, ...kept];
}

const sortedUnique = (values: readonly string[]): string[] => [...new Set(values)].sort();

function seenAgain(record: PromotionRecord, obs: Observation, at: string): PromotionRecord {
  // A list card of a promotion whose own page was read is presence only: it keeps the details.
  const listCardOnly = obs.promotion === undefined && record.promotion !== undefined;
  // `promotion` is undefined only when the record has none either, so the spread adds no key.
  const promotion = obs.promotion ?? record.promotion;
  return {
    ...record,
    status: 'active',
    last_seen: at,
    name: listCardOnly ? record.name : obs.name,
    ...(promotion === undefined ? {} : { promotion }),
    position: obs.position,
    anchors: uniqueAnchors([...record.anchors, ...obs.anchors]),
    known_fingerprints: sortedUnique([...record.known_fingerprints, signatureOf(obs)]),
    known_names: sortedUnique([...record.known_names, obs.name]),
  };
}

function firstSight(
  id: string,
  competitorId: string,
  obs: Observation,
  at: string,
): PromotionRecord {
  return {
    id,
    competitor_id: competitorId,
    first_seen: at,
    last_seen: at,
    status: 'active',
    anchors: obs.anchors,
    known_fingerprints: [signatureOf(obs)],
    known_names: [obs.name],
    rejected_matches: [],
    name: obs.name,
    ...(obs.promotion === undefined ? {} : { promotion: obs.promotion }),
    position: obs.position,
  };
}

function updateRecord(
  state: CompetitorState,
  promotionId: string,
  change: (r: PromotionRecord) => PromotionRecord,
): CompetitorState {
  return {
    ...state,
    promotions: state.promotions.map((r) => (r.id === promotionId ? change(r) : r)),
  };
}

/** The record without its open question. */
function withoutQuestion(record: PromotionRecord): Omit<PromotionRecord, 'provisional'> {
  const copy: { -readonly [K in keyof PromotionRecord]: PromotionRecord[K] } = { ...record };
  delete copy.provisional;
  return copy;
}

/** The user (or a later judge) confirms a provisional match: the signature stays an anchor. */
export function confirmMatch(
  state: CompetitorState,
  promotionId: string,
  signature: string,
): CompetitorState {
  return updateRecord(state, promotionId, (r) => {
    const answered = r.provisional?.signature === signature ? withoutQuestion(r) : r;
    return {
      ...answered,
      known_fingerprints: sortedUnique([...r.known_fingerprints, signature]),
    };
  });
}

/**
 * The user rejects a provisional match: an anti-anchor, so the pair is never matched or queried
 * again (decision 40). The record goes back to what it was before the match, so the promotion
 * the user says is different is never reported under this id (as renamed, or later as expired).
 * The observation becomes a new promotion at the next scan.
 */
export function rejectMatch(
  state: CompetitorState,
  promotionId: string,
  signature: string,
): CompetitorState {
  return updateRecord(state, promotionId, (r) => {
    const base = r.provisional?.signature === signature ? r.provisional.previous : r;
    return {
      ...base,
      known_fingerprints: base.known_fingerprints.filter((s) => s !== signature),
      rejected_matches: sortedUnique([...base.rejected_matches, signature]),
    };
  });
}
