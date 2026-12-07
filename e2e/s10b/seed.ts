/**
 * Seeds for the S10b e2e suite: the data screens in their `empty`, `first-run` and `default`
 * states, written to the e2e database (db/e2e.ts) that the web server reads. Test data only:
 * nothing here is ever shown by the app outside e2e.
 *
 * The rows are made the way the product makes them. Promotions are corpus ground truth
 * (fixtures/<capture>/expected.json, casino and live casino components), validated with
 * parsePromotion. Competitor records come from the identity engine (`applyScan` on a scan of
 * those promotions) and are stored with `writeState`; the run record, its per-vertical counts and
 * the change log are written by the worker's own `recordScan`; compliance results come from
 * `checkOwnPromotion`. The one exception is the breach in `default` (see `seedBreach`).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { ParsedPromotion, Product, Vertical } from '@betpromo/domain';
import { parsePromotion } from '@betpromo/domain';
import { checkPromotion } from '@betpromo/compliance';
import type { CompetitorState, Scan, ScanResult } from '@betpromo/identity';
import { applyScan, emptyState, inTransaction, writeState } from '@betpromo/identity';
import pg from 'pg';
import { recordScan } from '../../apps/worker/src/record-scan.ts';
import { checkOwnPromotion } from '../../apps/web/src/data/compliance-store.ts';
import { currentRuleset } from '../../apps/web/src/data/ruleset.ts';
import { e2eDatabaseUrl } from '../../db/e2e.ts';

export type SeedName = 'empty' | 'first-run' | 'default';

/** The tables a seed owns. `site_manifests` is S07's and is never touched. */
const SEEDED_TABLES = [
  'workspace',
  'own_promotions',
  'compliance_results',
  'promotion_changes',
  'scan_runs',
  'scan_jobs',
  'competitor_promotions',
  'competitor_pages',
  // S10d: references scan_targets, so it is emptied with it (the seed writes none).
  'competitor_learning',
  'scan_targets',
  // S10c: the operator's own rules change the ruleset version every seeded result carries.
  'own_rules',
  // S10c generate screens: batches, their promotions, results and chat, and export demand signals.
  // S10g: the chat's model calls reference the promotions, so they are emptied with them.
  'ai_calls',
  // S10h: the line chat; its messages reference the drafts, so they are emptied before them.
  'line_chat_messages',
  'generation_chat_messages',
  'generated_compliance_results',
  'generated_promotions',
  'generation_batches',
  'demand_signals',
] as const;

const FIXTURES = fileURLToPath(new URL('../../fixtures/', import.meta.url));
const SEEDED_VERTICALS: readonly Vertical[] = ['casino', 'live_casino'];

/**
 * One promotion of a corpus capture, cut to its casino and live casino components, or to the one
 * component at index `only` of the capture's list.
 */
export function fixture(capture: string, name: string, only?: number): ParsedPromotion {
  const file = JSON.parse(readFileSync(`${FIXTURES}${capture}/expected.json`, 'utf8')) as {
    promotions: { name: string; components: { vertical: Vertical }[] }[];
  };
  const found = file.promotions.find((p) => p.name === name);
  if (found === undefined) throw new Error(`${capture}: no promotion named ${name}`);
  const components = found.components.filter(
    (c, i) => SEEDED_VERTICALS.includes(c.vertical) && (only === undefined || i === only),
  );
  if (components.length === 0) throw new Error(`${capture}: ${name} has no casino component`);
  return parsePromotion({ ...found, components });
}

/** A promotion seen again under another name: the same text, the name line replaced. */
function renamed(promotion: ParsedPromotion, name: string): ParsedPromotion {
  // `verticals` is derived, never stated: parsePromotion derives it again.
  const stated: Record<string, unknown> = { ...promotion };
  delete stated['verticals'];
  const [, ...rest] = promotion.raw_text.split('\n');
  return parsePromotion({ ...stated, name, raw_text: [name, ...rest].join('\n') });
}

const PROMOTIONS = {
  welcome: fixture('olybet.eu-2026-11-27-2', 'GRAB A BONUS AND START SPINNING'),
  // The referrer's reward only: 30x wagering on the bonus, stated in its own component.
  referral: fixture('olybet.eu-2026-11-27-3', 'Refer a Friend', 0),
  drops: fixture('olybet.eu-2026-11-27-12', 'DROPS & WINS'),
  rush: fixture('olybet.eu-2026-11-27-6', 'LUCKY RUSH LEADERBOARDS'),
  express: fixture('olybet.eu-2026-11-27-5', 'Holiday Prize Express'),
  royale: fixture('olybet.eu-2026-11-27-11', '99 Royale'),
  welcome600: fixture('1win.io-2026-11-27-2', 'Welcome Bonus up to 600% and 500 FS'),
  maxx: fixture('promos.www.adjarabet.am-2026-11-13-3', 'MAXX'),
  slotRoyal: fixture('totogaming.am-2026-11-14-7', 'Սլոթ Ռոյալ'),
  bigLeague: fixture('promos.www.adjarabet.am-2026-11-13-2', 'BIG LEAGUE'),
  liveCashback: fixture('olybet.eu-2026-11-27-8', 'Live Casino Cashback'),
} as const;

/** The second scan's name for `rush`: different enough to be only a provisional match. */
const RUSH_RENAMED = 'WEEKLY SLOT CHALLENGE';

type Page = readonly [url: string, promotion: ParsedPromotion];

interface Competitor {
  readonly id: string;
  readonly domain: string;
  readonly first: readonly Page[];
  readonly second: readonly Page[];
}

const LEO: Competitor = {
  id: 'c-leo',
  domain: 'leovegas.com',
  first: [
    ['https://leovegas.com/promotions/drops-and-wins', PROMOTIONS.drops],
    ['https://leovegas.com/promotions/lucky-rush', PROMOTIONS.rush],
    ['https://leovegas.com/promotions/holiday-express', PROMOTIONS.express],
    ['https://leovegas.com/promotions/99-royale', PROMOTIONS.royale],
  ],
  // Renamed and moved: no anchor and no signature carries over, so the match is provisional.
  second: [
    ['https://leovegas.com/promotions/drops-and-wins', PROMOTIONS.drops],
    [
      'https://leovegas.com/promotions/weekly-slot-challenge',
      renamed(PROMOTIONS.rush, RUSH_RENAMED),
    ],
    ['https://leovegas.com/promotions/holiday-express', PROMOTIONS.express],
    ['https://leovegas.com/promotions/99-royale', PROMOTIONS.royale],
  ],
};

const SPIN: Competitor = {
  id: 'c-spin',
  domain: 'spinfield.example',
  first: [
    ['https://spinfield.example/promo/welcome', PROMOTIONS.welcome600],
    ['https://spinfield.example/promo/maxx', PROMOTIONS.maxx],
    ['https://spinfield.example/promo/slot-royal', PROMOTIONS.slotRoyal],
  ],
  // One new promotion: a significant change.
  second: [
    ['https://spinfield.example/promo/welcome', PROMOTIONS.welcome600],
    ['https://spinfield.example/promo/maxx', PROMOTIONS.maxx],
    ['https://spinfield.example/promo/slot-royal', PROMOTIONS.slotRoyal],
    ['https://spinfield.example/promo/big-league', PROMOTIONS.bigLeague],
  ],
};

/** Live casino only: its scans count casino 0 and unknown 0, so it reads "no casino". */
const LIVE: Competitor = {
  id: 'c-live',
  domain: 'livetables.example',
  first: [['https://livetables.example/offers/cashback', PROMOTIONS.liveCashback]],
  second: [['https://livetables.example/offers/cashback', PROMOTIONS.liveCashback]],
};

const COMPETITORS: readonly Competitor[] = [LEO, SPIN, LIVE];

const OWN: readonly { readonly id: string; readonly promotion: ParsedPromotion }[] = [
  { id: 'own-referral', promotion: PROMOTIONS.referral },
  { id: 'own-welcome', promotion: PROMOTIONS.welcome },
];

/** The rule of the seeded breach: a real rule of the bundled ruleset (UKGC 10x wagering cap). */
const BREACH_RULE_ID = 'UKGC-BON-001';

/**
 * What the spec asserts against. Ids, domains and counts come from the definitions above; the
 * change counts follow from the second scans (the seed checks the provisional match itself).
 */
/** How long before the seed's `now` each competitor's first scan ran, by state: its history start. */
const FIRST_SCAN_HOURS_AGO = { 'first-run': 2, default: 26 } as const;

export const SEED = {
  competitors: {
    leo: {
      id: LEO.id,
      domain: LEO.domain,
      firstScan: LEO.first.length,
      secondScan: LEO.second.length,
      /**
       * What removing it destroys, by state. The first scan is the baseline and records no change
       * (D2); the second matches all four pages (the rename provisionally), so it keeps four
       * promotions and records one change.
       */
      promotions: { 'first-run': LEO.first.length, default: LEO.second.length },
      changes: { 'first-run': 0, default: 1 },
      firstScanHoursAgo: FIRST_SCAN_HOURS_AGO,
    },
    noCasino: { id: LIVE.id, domain: LIVE.domain },
  },
  ownPromotions: OWN.length,
  breachRule: BREACH_RULE_ID,
  /** Changes 7d in `default`: the provisional rename at leovegas and the new one at spinfield. */
  changed: 2,
  /** Activity rows in `default`: the same two promotions, one row each. */
  activity: 2,
} as const;

const HOUR = 3_600_000;
const iso = (at: Date): string => at.toISOString();
const day = (at: Date): string => iso(at).slice(0, 10);

function scanOf(competitor: Competitor, pages: readonly Page[], at: Date): Scan {
  return {
    competitor_id: competitor.id,
    scanned_at: iso(at),
    complete: true,
    pages: pages.map(([url, promotion]) => ({
      url,
      kind: 'item',
      text_hash: `${url}#${promotion.name}`,
      observations: [{ kind: 'parsed', promotion }],
    })),
  };
}

/** One complete scan, stored as the worker stores it (apps/worker/src/night.ts, `recordScan`). */
async function storeScan(
  client: pg.ClientBase,
  competitor: Competitor,
  verticals: readonly Vertical[],
  before: CompetitorState,
  pages: readonly Page[],
  at: Date,
): Promise<ScanResult> {
  const scan = scanOf(competitor, pages, at);
  let next = 0;
  const result = applyScan(
    before,
    scan,
    () => `${competitor.id}-p${String(++next + before.promotions.length)}`,
  );
  await writeState(client, result.state);
  // The worker's own writer: the run record, its per-vertical counts and the change log.
  await recordScan(client, {
    competitorId: competitor.id,
    night: day(at),
    startedAt: iso(at),
    finishedAt: iso(at),
    report: { complete: true, reasons: [] },
    verticals,
    before,
    scan,
    result,
  });
  return result;
}

async function insertWorkspace(
  client: pg.ClientBase,
  products: readonly Product[],
  jurisdictions: readonly string[],
): Promise<void> {
  await client.query(
    `INSERT INTO workspace (id, name, website, products, jurisdictions, created_at)
     VALUES ('default', 'Seed Casino', 'https://operator.example', $1, $2, now())`,
    [JSON.stringify(products), JSON.stringify(jurisdictions)],
  );
}

async function insertOwnPromotions(client: pg.ClientBase, today: string): Promise<void> {
  const ruleset = await currentRuleset(client);
  for (const { id, promotion } of OWN) {
    await client.query(
      `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
       VALUES ($1, 'website', 'https://operator.example/promotions', $2, now(), now())`,
      [id, JSON.stringify(promotion)],
    );
    await checkOwnPromotion(client, id, { ruleset, today });
  }
}

/**
 * Every bundled rule is still pending review, so the stored check (`checkOwnPromotion`) runs none
 * of them and no real result can breach today. To show a flag card, `default` runs the engine
 * (`checkPromotion`) with one real rule, UKGC-BON-001 (wagering at most 10x the bonus), treated as
 * active, on the referral offer, whose one component states 30x wagering on the bonus. The
 * breach, its detail and its citation are the engine's own output under the rule's own logic; the
 * only thing overridden is the rule's `pending` status. The result is added to the referral
 * offer's stored result, which stays current (today's ruleset version, the held jurisdictions).
 */
async function seedBreach(client: pg.ClientBase, today: string): Promise<void> {
  const ruleset = await currentRuleset(client);
  const rule = ruleset.rules.find((r) => r.id === BREACH_RULE_ID);
  if (rule === undefined) throw new Error(`${BREACH_RULE_ID} is not in the bundled ruleset`);
  const report = await checkPromotion({
    promotion: PROMOTIONS.referral,
    observedOn: today,
    jurisdictions: [rule.jurisdiction],
    ruleset: { ...ruleset, rules: [{ ...rule, status: 'active' }] },
  });
  const breach = report.results.find((r) => r.rule_id === BREACH_RULE_ID);
  if (breach?.outcome !== 'breach') {
    throw new Error(`${BREACH_RULE_ID} on the referral offer: ${breach?.outcome ?? 'no result'}`);
  }
  const { rowCount } = await client.query(
    `UPDATE compliance_results
        SET report = jsonb_set(report, '{results}', (report -> 'results') || $2::jsonb)
      WHERE promotion_id = $1`,
    ['own-referral', JSON.stringify([breach])],
  );
  if (rowCount !== 1) throw new Error('own-referral has no stored compliance result');
}

async function seedCompetitors(
  client: pg.ClientBase,
  verticals: readonly Vertical[],
  now: Date,
  scans: 1 | 2,
): Promise<void> {
  for (const competitor of COMPETITORS) {
    await client.query(
      `INSERT INTO scan_targets (competitor_id, domain, active_verticals) VALUES ($1, $2, $3)`,
      [competitor.id, competitor.domain, JSON.stringify(verticals)],
    );
    // first-run: one scan two hours ago. default: a day earlier, then two hours ago.
    const firstAt = new Date(
      now.getTime() - FIRST_SCAN_HOURS_AGO[scans === 1 ? 'first-run' : 'default'] * HOUR,
    );
    const first = await storeScan(
      client,
      competitor,
      verticals,
      emptyState(competitor.id),
      competitor.first,
      firstAt,
    );
    if (scans === 1) continue;
    const second = await storeScan(
      client,
      competitor,
      verticals,
      first.state,
      competitor.second,
      new Date(now.getTime() - 2 * HOUR),
    );
    const expected = competitor === LEO ? 1 : 0;
    if (second.provisional.length !== expected) {
      throw new Error(
        `${competitor.domain}: expected ${String(expected)} provisional matches, got ${String(second.provisional.length)}`,
      );
    }
  }
}

/**
 * Replaces the seeded tables with one state, in one transaction. Returns the seed's `now`: the
 * scan times are fixed offsets before it (`SEED.competitors.leo.firstScanHoursAgo`).
 */
export async function seedState(state: SeedName): Promise<Date> {
  const now = new Date();
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    await inTransaction(client, async () => {
      await client.query(`TRUNCATE ${SEEDED_TABLES.join(', ')} RESTART IDENTITY`);
      if (state === 'empty') {
        await insertWorkspace(client, ['casino'], ['UKGC', 'Curacao']);
        return;
      }
      const products: readonly Product[] = ['casino', 'live_casino'];
      await insertWorkspace(client, products, ['UKGC', 'MGA', 'Curacao']);
      await seedCompetitors(client, SEEDED_VERTICALS, now, state === 'first-run' ? 1 : 2);
      await insertOwnPromotions(client, day(now));
      if (state === 'default') await seedBreach(client, day(now));
    });
  } finally {
    await client.end();
  }
  return now;
}

/** A competitor the operator added that no scan has read yet (see `addUnreadCompetitor`). */
const UNREAD = { id: 'c-new', domain: 'newcomer.example' } as const;

/**
 * Extends the current state with one configured competitor and nothing read for it: no scan, no
 * record. Not a seed of its own: it adds to whatever state was seeded last.
 */
export async function addUnreadCompetitor(): Promise<{ readonly domain: string }> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO scan_targets (competitor_id, domain, active_verticals) VALUES ($1, $2, $3)`,
      [UNREAD.id, UNREAD.domain, JSON.stringify(['casino'])],
    );
  } finally {
    await client.end();
  }
  return { domain: UNREAD.domain };
}

/**
 * The seeded provisional match after the operator answered: the stored decision, whether the
 * identity record still has an open question, and whether the pair is now an anti-anchor.
 */
export async function provisionalOutcome(): Promise<{
  decision: string | null;
  open: boolean;
  rejected: boolean;
}> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    const { rows } = await client.query<{
      decision: string | null;
      open: boolean;
      rejected: boolean;
    }>(
      `SELECT c.decision,
              p.provisional IS NOT NULL AS open,
              p.rejected_matches ? (c.provisional ->> 'signature') AS rejected
         FROM promotion_changes c
         JOIN competitor_promotions p
           ON p.id = c.promotion_id AND p.competitor_id = c.competitor_id
        WHERE c.provisional IS NOT NULL`,
    );
    if (rows.length !== 1)
      throw new Error(`expected one provisional change, got ${String(rows.length)}`);
    const [row] = rows;
    if (row === undefined) throw new Error('no provisional change');
    return row;
  } finally {
    await client.end();
  }
}

/**
 * One copy of the S10b suite at a time: the seeds share one database. A session-level advisory
 * lock, held on its own connection from the suite's first hook to its last; a worker that dies
 * drops its connection and so its lock.
 */
const LOCK_KEY = 'betpromo-e2e-s10b-seed';
let lockClient: pg.Client | undefined;

export async function acquireSeedLock(): Promise<void> {
  if (lockClient !== undefined) return;
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  await client.query('SELECT pg_advisory_lock(hashtext($1))', [LOCK_KEY]);
  lockClient = client;
}

export async function releaseSeedLock(): Promise<void> {
  const client = lockClient;
  if (client === undefined) return;
  lockClient = undefined;
  try {
    await client.query('SELECT pg_advisory_unlock(hashtext($1))', [LOCK_KEY]);
  } finally {
    await client.end();
  }
}
