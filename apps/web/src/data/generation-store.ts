/**
 * Generated promotions and their chat (S09; decisions 31, 32). A batch is one click of "Generate
 * promotions": the generator (packages/generation) runs on the workspace's own promotions and the
 * competitors' parsed promotions, and every proposal is checked for compliance at once. A chat
 * message is interpreted, its patch (if any) applied through `applyPatch` — the one write path —
 * the promotion re-checked, and the message, the reply and the result stored in one transaction.
 * A reply is stored only as a chat message, never as promotion content.
 *
 * A stored compliance result is stale when it was made under another ruleset version or other
 * jurisdictions than today's, or before the promotion's last edit: the same test as
 * compliance-store.ts. A view says so (`stale`), and `recheckStaleGenerated` re-checks them.
 *
 * The ruleset is passed in (it includes the operator's own rules), so this module never decides
 * which rules exist. The generator obeys it (and the operator's generation limits) when it drafts,
 * and the same ruleset checks the result: a draft is checked as a draft (no page yet, so the
 * terms-link rule is not assessed). No judge is passed: no model call is made. Relative imports
 * only, like the rest of this folder.
 */
import type { ComplianceReport, Ruleset } from '@betpromo/compliance';
import { CHECK_LOGIC_VERSION, INTERNAL, rulesetVersion } from '@betpromo/compliance';
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import type {
  AgentTurnResult,
  ChatInterpreter,
  ChatTurnFacts,
  ChatWorkspace,
  CommitResult,
  CompetitorInput,
  ComplianceContext,
  DraftKind,
  GeneratedPromotion,
  GenerationInput,
  GenerationSettings,
  HistoryMessage,
  Intent,
  LibraryPromotion,
  NoticeKind,
  Origin,
  Patch,
  Reason,
  Stance,
  StepCode,
  TargetLine,
} from '@betpromo/generation';
import {
  chatTurn,
  checkGenerated,
  generate,
  inActiveVerticals,
  parseSettings,
  parseTargetLine,
  recordEdits,
  sameLineOffers,
  tryPatch,
} from '@betpromo/generation';
import type { ClientBase } from 'pg';
import { MAX_MESSAGE_LENGTH } from '../lib/chat-limits.ts';
import { loadState } from '@betpromo/identity';
import { OWN_WEBSITE_ID } from './compare-view.ts';
import { loadCompetitorDetail, loadCompetitors } from './competitors.ts';
import { shownCompliance } from './generated-compliance.ts';
import { loadGenerationLimits, loadGenerationLimitsView } from './generation-limits.ts';
import { loadOwnPromotions, parseStoredPromotion } from './own.ts';
import { sourceUrlOf } from './promotion-source.ts';
import { currentRuleset, withLatestRuleset } from './ruleset.ts';
import type { Workspace } from './workspace.ts';
import { loadWorkspace } from './workspace.ts';

export interface GenerationDeps {
  readonly ruleset: Ruleset;
  /** Today, YYYY-MM-DD: the day a generated promotion counts as observed. */
  readonly today: string;
  /** The clock for stored timestamps and competitor status. */
  readonly now: Date;
  /** The chat interpreter; the deterministic one when absent. */
  readonly interpreter?: ChatInterpreter;
}

export interface StoredCompliance {
  readonly observedOn: string;
  readonly rulesetVersion: string;
  readonly jurisdictions: readonly string[];
  readonly report: ComplianceReport;
  readonly checkedAt: string;
  /**
   * True when the result was made under another ruleset or other jurisdictions than today's, or
   * before the promotion's last edit. A stale result is never shown as the current one.
   */
  readonly stale: boolean;
}

/** The ruleset a view's results are judged current against; the workspace ruleset by default. */
export interface CurrentRules {
  readonly ruleset: Ruleset;
}

export interface RecheckDeps {
  readonly ruleset: Ruleset;
  /** Today, YYYY-MM-DD: the day a generated promotion counts as observed. */
  readonly today: string;
  /** The clock for the stored `checked_at`. */
  readonly now: Date;
}

export interface GeneratedPromotionView {
  readonly id: string;
  readonly batchId: string;
  readonly position: number;
  readonly origin: Origin;
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  readonly createdAt: string;
  readonly updatedAt: string;
  /** Absent only if no check was ever stored. */
  readonly compliance?: StoredCompliance;
}

/**
 * A batch's settings as stored: the settings row, plus the line for a one-line batch ("Generate"
 * on a /compare row).
 */
export type BatchSettings = GenerationSettings & {
  readonly line?: TargetLine;
  /** `chat`: the line's draft made in the AI chat (S10h). */
  readonly source?: 'chat';
};

export interface BatchSummary {
  readonly id: string;
  readonly settings: BatchSettings;
  readonly createdAt: string;
  readonly promotions: number;
}

export interface BatchView {
  readonly id: string;
  readonly settings: BatchSettings;
  readonly createdAt: string;
  readonly promotions: readonly GeneratedPromotionView[];
}

/** How a chat turn ended. Messages stored before the AI chat (S10g) are complete. */
export type ChatMessageStatus = 'complete' | 'stopped' | 'failed';

export interface ChatMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly patch?: Patch;
  /** The work an AI turn did, as step codes; the screen words them. */
  readonly steps?: readonly { code: StepCode; detail?: string }[];
  /** The model's summarized reasoning. Never promotion content. */
  readonly thinking?: string;
  /** Drafted headline, copy or terms. Never promotion content. */
  readonly drafts?: readonly { kind: DraftKind; text: string }[];
  readonly notices?: readonly { kind: NoticeKind; detail?: string }[];
  readonly status: ChatMessageStatus;
  readonly createdAt: string;
}

export interface ChatResult {
  readonly intent: Intent;
  readonly reply: string;
  readonly patch?: Patch;
  /** The promotion after the turn, with its latest compliance result. */
  readonly promotion: GeneratedPromotionView;
  readonly messages: readonly ChatMessage[];
}

/** The generator's input, read from the database for the workspace's verticals. */
export async function loadGenerationInput(
  client: ClientBase,
  workspace: Workspace,
  settings: GenerationSettings,
  now: Date,
): Promise<GenerationInput> {
  const own = await loadOwnPromotions(client);
  return {
    verticals: workspace.verticals,
    own: own.map((p) => p.promotion),
    competitors: await loadCompetitorInputs(client, workspace, now),
    settings,
  };
}

/**
 * Each competitor with its active parsed promotions in the workspace's verticals, each with the
 * page a scan read it from when known (the chat links it; the generator does not use it).
 */
async function loadCompetitorInputs(
  client: ClientBase,
  workspace: Workspace,
  now: Date,
): Promise<CompetitorInput[]> {
  const competitors: CompetitorInput[] = [];
  for (const competitor of await loadCompetitors(client, workspace, now)) {
    const { records, sources } = await loadCompetitorDetail(
      client,
      competitor.id,
      workspace.verticals,
    );
    competitors.push({
      id: competitor.id,
      label: competitor.domain,
      presence: competitor.presence,
      // Only active records with a parsed promotion, as on the comparison screen.
      promotions: records.flatMap((r) =>
        r.status === 'active' && r.promotion !== undefined
          ? [
              {
                id: r.id,
                promotion: parseStoredPromotion(r.promotion),
                ...(sources[r.id] === undefined ? {} : { link: sources[r.id] }),
              },
            ]
          : [],
      ),
    });
  }
  return competitors;
}

async function requireWorkspace(client: ClientBase): Promise<Workspace> {
  const workspace = await loadWorkspace(client);
  if (workspace === undefined) throw new Error('no workspace: set up the operator first');
  return workspace;
}

/**
 * Runs `work` in a savepoint of the caller's transaction. The caller owns the transaction (in the
 * app, `withLatestRuleset`, which holds the re-check lock until its COMMIT); this module never
 * sends BEGIN or COMMIT, so it never ends the caller's transaction or frees its lock early. When
 * `work` returns undefined the savepoint is rolled back, which also frees the row locks taken
 * inside it. Outside a transaction Postgres refuses the SAVEPOINT, so a caller that forgot to open
 * one fails loudly instead of writing without the lock.
 */
async function inSavepoint<T>(
  client: ClientBase,
  name: string,
  work: () => Promise<T | undefined>,
): Promise<T | undefined> {
  await client.query(`SAVEPOINT ${name}`);
  const result = await work();
  if (result === undefined) await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
  await client.query(`RELEASE SAVEPOINT ${name}`);
  return result;
}

/**
 * What a generated result's `ruleset_version` column holds: the ruleset version and the engine's
 * check logic version. A result made under other rules, or by older check logic, is stale.
 */
export const storedVersion = (ruleset: Ruleset): string =>
  `${rulesetVersion(ruleset)}+check${String(CHECK_LOGIC_VERSION)}`;

/** The ruleset version alone, as the view shows it. */
const rulesetPart = (stored: string): string => stored.split('+check')[0] ?? stored;

/** Stored as a set: sorted, without repeats (the same rule as compliance-store.ts). */
const asStored = (jurisdictions: readonly string[]): string[] => [...new Set(jurisdictions)].sort();

async function storeResult(
  client: ClientBase,
  promotionId: string,
  report: ComplianceReport,
  jurisdictions: readonly string[],
  deps: RecheckDeps,
): Promise<void> {
  await client.query(
    `INSERT INTO generated_compliance_results
       (promotion_id, observed_on, ruleset_version, jurisdictions, report, checked_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (promotion_id) DO UPDATE SET
       observed_on = EXCLUDED.observed_on,
       ruleset_version = EXCLUDED.ruleset_version,
       jurisdictions = EXCLUDED.jurisdictions,
       report = EXCLUDED.report,
       checked_at = EXCLUDED.checked_at`,
    [
      promotionId,
      deps.today,
      storedVersion(deps.ruleset),
      JSON.stringify(asStored(jurisdictions)),
      JSON.stringify(report),
      deps.now,
    ],
  );
}

/** The rules the generator obeys and the check uses: the deps' ruleset, today's licences. */
const rulesOf = (workspace: Workspace, deps: RecheckDeps): ComplianceContext => ({
  ruleset: deps.ruleset,
  jurisdictions: workspace.jurisdictions,
  observedOn: deps.today,
});

/** Stores one batch and a compliance result per promotion, in a savepoint; returns its id. */
async function storeBatch(
  client: ClientBase,
  settings: BatchSettings,
  generated: readonly GeneratedPromotion[],
  workspace: Workspace,
  deps: GenerationDeps,
): Promise<BatchView> {
  const compliance = rulesOf(workspace, deps);
  const reports = await Promise.all(generated.map((g) => checkGenerated(g.promotion, compliance)));

  const batchId = await inSavepoint(client, 'generation_batch', async () => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO generation_batches (settings, created_at) VALUES ($1, $2) RETURNING id::text`,
      [JSON.stringify(settings), deps.now],
    );
    const id = rows[0]?.id;
    if (id === undefined) throw new Error('batch insert returned no id');
    for (const [position, g] of generated.entries()) {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO generated_promotions
           (batch_id, position, origin, promotion, reasons, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id::text`,
        [
          id,
          position,
          JSON.stringify(g.origin),
          JSON.stringify(g.promotion),
          JSON.stringify(g.reasons),
          deps.now,
        ],
      );
      const promotionId = inserted.rows[0]?.id;
      const report = reports[position];
      if (promotionId === undefined || report === undefined) {
        throw new Error('generated promotion insert returned no id');
      }
      await storeResult(client, promotionId, report, workspace.jurisdictions, deps);
    }
    return id;
  });
  if (batchId === undefined) throw new Error('batch insert returned no id');
  const batch = await loadBatch(client, batchId, { ruleset: deps.ruleset });
  if (batch === undefined) throw new Error(`batch ${batchId} vanished after insert`);
  return batch;
}

/**
 * Stores a draft the AI chat made for a line (S10h) as a one-line batch with its compliance result,
 * the same way as every batch, so "Your draft", compliance and Export keep working. Runs inside
 * the caller's transaction.
 */
export async function storeChatDraft(
  client: ClientBase,
  line: TargetLine,
  generated: GeneratedPromotion,
  deps: GenerationDeps,
): Promise<GeneratedPromotionView> {
  const workspace = await requireWorkspace(client);
  const settings: BatchSettings = {
    count: 1,
    verticals: [line.vertical],
    stance: await loadSavedStance(client),
    line,
    source: 'chat',
  };
  const batch = await storeBatch(client, settings, [generated], workspace, deps);
  const view = batch.promotions[0];
  if (view === undefined) throw new Error(`batch ${batch.id} holds no promotion`);
  return view;
}

/**
 * The generator's draft of one line, not stored: what Generate would make (S10h, the `generator`
 * base of a chat draft). Throws like `createLineBatch` when no competitor promotion is on the line.
 */
export async function generatorDraft(
  client: ClientBase,
  line: TargetLine,
  deps: GenerationDeps,
): Promise<GeneratedPromotion> {
  const workspace = await requireWorkspace(client);
  const settings = parseSettings(
    { count: 1, verticals: [line.vertical], stance: await loadSavedStance(client) },
    workspace.verticals,
  );
  const input = await loadGenerationInput(client, workspace, settings, deps.now);
  const [one] = generate({
    ...input,
    limits: await loadGenerationLimits(client),
    rules: rulesOf(workspace, deps),
    line,
  });
  if (one === undefined) throw new Error('nothing was generated for the line');
  return one;
}

/**
 * Generates a batch from the workspace and stores it with a compliance result per promotion. The
 * generator obeys the operator's generation limits and the ruleset in `deps` (repairing what it
 * can; what it cannot is said in a reason and flagged by the check). Throws on settings outside
 * the operator's active verticals, or with no workspace. Runs inside the caller's transaction
 * (`withLatestRuleset` in the app) and throws outside one.
 */
export async function createBatch(
  client: ClientBase,
  rawSettings: unknown,
  deps: GenerationDeps,
): Promise<BatchView> {
  const workspace = await requireWorkspace(client);
  const settings = parseSettings(rawSettings, workspace.verticals);
  const input = await loadGenerationInput(client, workspace, settings, deps.now);
  const generated = generate({
    ...input,
    limits: await loadGenerationLimits(client),
    rules: rulesOf(workspace, deps),
  });
  return storeBatch(client, settings, generated, workspace, deps);
}

/** The stance the operator last generated with (the newest batch's); conservative before any. */
export async function loadSavedStance(client: ClientBase): Promise<Stance> {
  // Saved on Settings (S10h); before that, the stance of the newest batch.
  const saved = await client.query<{ stance: string | null }>(
    `SELECT generation_stance AS stance FROM workspace WHERE id = 'default'`,
  );
  const own = saved.rows[0]?.stance;
  if (own === 'aggressive' || own === 'conservative') return own;
  const { rows } = await client.query<{ stance: unknown }>(
    `SELECT settings ->> 'stance' AS stance FROM generation_batches
      ORDER BY created_at DESC, id DESC LIMIT 1`,
  );
  const stance = rows[0]?.stance;
  return stance === 'aggressive' ? 'aggressive' : 'conservative';
}

/** Saves the counter-offer stance on the workspace (S10h: it moved from /generate to Settings). */
export async function saveStance(client: ClientBase, stance: Stance): Promise<void> {
  await client.query(`UPDATE workspace SET generation_stance = $1 WHERE id = 'default'`, [stance]);
}

/**
 * "Generate" on one comparison line (a /compare row): a one-promotion batch for that line with the
 * operator's saved stance (`loadSavedStance`), their generation limits and the ruleset in `deps`,
 * stored and checked like any batch. The batch's settings name the line. Throws, storing nothing,
 * when the line's product is not one the operator runs or no competitor promotion is on the line.
 * Runs inside the caller's transaction (`withLatestRuleset` in the app) and throws outside one.
 * `rawLine` may be untrusted: it is validated with `parseTargetLine` (a known product, row and
 * form) and stored as exactly `{ vertical, row, form }`.
 */
export async function createLineBatch(
  client: ClientBase,
  rawLine: unknown,
  deps: GenerationDeps,
): Promise<BatchView> {
  // Comes from a request: checked, and only its three keys are kept and stored.
  const line: TargetLine = parseTargetLine(rawLine);
  const workspace = await requireWorkspace(client);
  const settings = parseSettings(
    { count: 1, verticals: [line.vertical], stance: await loadSavedStance(client) },
    workspace.verticals,
  );
  const input = await loadGenerationInput(client, workspace, settings, deps.now);
  const generated = generate({
    ...input,
    limits: await loadGenerationLimits(client),
    rules: rulesOf(workspace, deps),
    line,
  });
  return storeBatch(client, { ...settings, line }, generated, workspace, deps);
}

interface PromotionRow {
  id: string;
  batch_id: string;
  position: number;
  origin: Origin;
  promotion: unknown;
  reasons: Reason[];
  created_at: Date;
  updated_at: Date;
  observed_on: string | null;
  ruleset_version: string | null;
  jurisdictions: string[] | null;
  report: ComplianceReport | null;
  checked_at: Date | null;
}

const PROMOTION_SELECT = `
  SELECT p.id::text AS id, p.batch_id::text AS batch_id, p.position, p.origin, p.promotion,
         p.reasons, p.created_at, p.updated_at,
         to_char(r.observed_on, 'YYYY-MM-DD') AS observed_on, r.ruleset_version,
         r.jurisdictions, r.report, r.checked_at
    FROM generated_promotions p
    LEFT JOIN generated_compliance_results r ON r.promotion_id = p.id`;

/** What a stored result is compared with: today's ruleset version and jurisdictions. */
interface Today {
  readonly version: string;
  readonly jurisdictions: readonly string[];
}

async function today(client: ClientBase, current: CurrentRules | undefined): Promise<Today> {
  const ruleset = current?.ruleset ?? (await currentRuleset(client));
  const workspace = await loadWorkspace(client);
  return { version: storedVersion(ruleset), jurisdictions: workspace?.jurisdictions ?? [] };
}

function isStale(row: PromotionRow & { checked_at: Date }, now: Today): boolean {
  if (row.ruleset_version !== now.version) return true;
  if (row.checked_at.getTime() < row.updated_at.getTime()) return true;
  const was = asStored(row.jurisdictions ?? []);
  const held = asStored(now.jurisdictions);
  return was.length !== held.length || was.some((j, i) => j !== held[i]);
}

function toView(row: PromotionRow, now: Today): GeneratedPromotionView {
  const compliance: StoredCompliance | undefined =
    row.report === null ||
    row.observed_on === null ||
    row.ruleset_version === null ||
    row.jurisdictions === null ||
    row.checked_at === null
      ? undefined
      : {
          observedOn: row.observed_on,
          rulesetVersion: rulesetPart(row.ruleset_version),
          jurisdictions: row.jurisdictions,
          report: row.report,
          checkedAt: row.checked_at.toISOString(),
          stale: isStale({ ...row, checked_at: row.checked_at }, now),
        };
  return {
    id: row.id,
    batchId: row.batch_id,
    position: row.position,
    origin: row.origin,
    promotion: parseStoredPromotion(row.promotion),
    reasons: row.reasons,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    ...(compliance === undefined ? {} : { compliance }),
  };
}

const isId = (id: string): boolean => /^[1-9][0-9]{0,17}$/.test(id);

/** Every batch, newest first, with how many promotions it holds. */
export async function listBatches(client: ClientBase): Promise<BatchSummary[]> {
  const { rows } = await client.query<{
    id: string;
    settings: BatchSettings;
    created_at: Date;
    promotions: number;
  }>(
    `SELECT b.id::text AS id, b.settings, b.created_at,
            (SELECT count(*) FROM generated_promotions p WHERE p.batch_id = b.id)::int AS promotions
       FROM generation_batches b
      ORDER BY b.created_at DESC, b.id DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    settings: row.settings,
    createdAt: row.created_at.toISOString(),
    promotions: row.promotions,
  }));
}

/**
 * One batch with its promotions in order; undefined for an unknown id. Each result's `stale` is
 * judged against `current.ruleset`, or the workspace ruleset when none is passed.
 */
export async function loadBatch(
  client: ClientBase,
  id: string,
  current?: CurrentRules,
): Promise<BatchView | undefined> {
  if (!isId(id)) return undefined;
  const { rows } = await client.query<{
    id: string;
    settings: BatchSettings;
    created_at: Date;
  }>(`SELECT id::text AS id, settings, created_at FROM generation_batches WHERE id = $1`, [id]);
  const batch = rows[0];
  if (batch === undefined) return undefined;
  const promotions = await client.query<PromotionRow>(
    `${PROMOTION_SELECT} WHERE p.batch_id = $1 ORDER BY p.position`,
    [id],
  );
  const now = await today(client, current);
  return {
    id: batch.id,
    settings: batch.settings,
    createdAt: batch.created_at.toISOString(),
    promotions: promotions.rows.map((row) => toView(row, now)),
  };
}

/**
 * One generated promotion with its latest compliance result; undefined for an unknown id. The
 * result's `stale` is judged against `current.ruleset`, or the workspace ruleset when none is passed.
 */
export async function loadGeneratedPromotion(
  client: ClientBase,
  id: string,
  current?: CurrentRules,
): Promise<GeneratedPromotionView | undefined> {
  if (!isId(id)) return undefined;
  const { rows } = await client.query<PromotionRow>(`${PROMOTION_SELECT} WHERE p.id = $1`, [id]);
  const row = rows[0];
  return row === undefined ? undefined : toView(row, await today(client, current));
}

/**
 * Re-checks every generated promotion with no result, or whose result is from another ruleset or
 * jurisdictions, or older than the promotion's last edit (the same test as `recheckStale` in
 * compliance-store.ts). Opens no transaction of its own, so it can run inside a caller's (the
 * re-check lock in ruleset.ts). No judge: no model call is made.
 */
export async function recheckStaleGenerated(
  client: ClientBase,
  deps: RecheckDeps,
): Promise<{ readonly checked: number }> {
  const workspace = await loadWorkspace(client);
  if (workspace === undefined) return { checked: 0 };
  const { rows } = await client.query<{ id: string; promotion: unknown }>(
    `SELECT p.id::text AS id, p.promotion FROM generated_promotions p
       LEFT JOIN generated_compliance_results r ON r.promotion_id = p.id
      WHERE r.promotion_id IS NULL
         OR r.ruleset_version <> $1
         OR r.jurisdictions IS DISTINCT FROM $2::jsonb
         OR r.checked_at < p.updated_at
      ORDER BY p.id`,
    [storedVersion(deps.ruleset), JSON.stringify(asStored(workspace.jurisdictions))],
  );
  const compliance = {
    ruleset: deps.ruleset,
    jurisdictions: workspace.jurisdictions,
    observedOn: deps.today,
  };
  for (const row of rows) {
    const report = await checkGenerated(parseStoredPromotion(row.promotion), compliance);
    await storeResult(client, row.id, report, workspace.jurisdictions, deps);
  }
  return { checked: rows.length };
}

/**
 * What the generate screens run before they read: every stale generated result is checked again
 * under the re-check lock with the latest ruleset (`withLatestRuleset`), so a rule change shows at
 * once instead of "not checked yet". Mechanical rules only: no model call. Returns the ruleset the
 * results were checked with, to judge what is shown against it.
 */
export async function recheckStaleForScreens(client: ClientBase, now: Date): Promise<Ruleset> {
  return withLatestRuleset(client, async (ruleset) => {
    await recheckStaleGenerated(client, { ruleset, today: now.toISOString().slice(0, 10), now });
    return ruleset;
  });
}

/** The chat of one generated promotion, oldest first. */
export async function loadChat(client: ClientBase, promotionId: string): Promise<ChatMessage[]> {
  if (!isId(promotionId)) return [];
  const { rows } = await client.query<{
    id: string;
    role: 'user' | 'assistant';
    text: string;
    patch: Patch | null;
    steps: NonNullable<ChatMessage['steps']> | null;
    thinking: string | null;
    drafts: NonNullable<ChatMessage['drafts']> | null;
    notices: NonNullable<ChatMessage['notices']> | null;
    status: ChatMessageStatus;
    created_at: Date;
  }>(
    `SELECT id::text AS id, role, text, patch, steps, thinking, drafts, notices, status,
            created_at
       FROM generation_chat_messages m
      -- By the numeric column: the output alias "id" is text, where '10' sorts before '9'.
      WHERE promotion_id = $1 ORDER BY m.id`,
    [promotionId],
  );
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    text: row.text,
    ...(row.patch === null ? {} : { patch: row.patch }),
    ...(row.steps === null ? {} : { steps: row.steps }),
    ...(row.thinking === null ? {} : { thinking: row.thinking }),
    ...(row.drafts === null ? {} : { drafts: row.drafts }),
    ...(row.notices === null ? {} : { notices: row.notices }),
    status: row.status,
    createdAt: row.created_at.toISOString(),
  }));
}

/** Said when the promotion kept changing while a message was being read. */
export const CHANGED_MEANWHILE_REPLY =
  'This promotion was changed by someone else while I was reading your message, so nothing changed. Please look at the new values and send your message again.';

/**
 * One chat turn on one generated promotion. The promotion is read and the message interpreted
 * (and the patched promotion re-checked) without holding the row, so a slow interpreter never
 * blocks anyone. Then, in one write transaction, the row is locked and its version compared with
 * the one read: unchanged, the message and the reply are stored as chat messages and a patch, if
 * the interpreter produced a valid one, is written with its compliance result. A patch applied
 * through `applyPatch` (inside `chatTurn`) is the only write to the promotion. If another edit
 * landed meanwhile, the message is interpreted once more on the new state; if it changed again,
 * nothing of this message is applied and the reply says so.
 *
 * Runs inside the caller's transaction (`withLatestRuleset` in the app, so the re-check lock is
 * held until the writes commit) and throws outside one. Each attempt is a savepoint: an attempt
 * that finds the version changed rolls it back, which frees the row lock before the next attempt
 * is interpreted.
 */
export async function sendChatMessage(
  client: ClientBase,
  promotionId: string,
  message: string,
  deps: GenerationDeps,
): Promise<ChatResult> {
  const text = message.trim();
  if (text === '') throw new Error('an empty message');
  if (text.length > MAX_MESSAGE_LENGTH) {
    throw new Error(`a message longer than ${String(MAX_MESSAGE_LENGTH)} characters`);
  }
  if (!isId(promotionId)) throw new Error(`generated promotion ${promotionId} not found`);
  const workspace = await requireWorkspace(client);
  const compliance = {
    ruleset: deps.ruleset,
    jurisdictions: workspace.jurisdictions,
    observedOn: deps.today,
  };

  const storeMessages = (reply: string, patch: Patch | undefined) =>
    client.query(
      `INSERT INTO generation_chat_messages (promotion_id, role, text, patch, created_at)
       VALUES ($1, 'user', $2, NULL, $3), ($1, 'assistant', $4, $5, $3)`,
      [promotionId, text, deps.now, reply, patch === undefined ? null : JSON.stringify(patch)],
    );

  let turn: Awaited<ReturnType<typeof chatTurn>> | undefined;
  for (let attempt = 0; attempt < 2 && turn === undefined; attempt += 1) {
    const { rows } = await client.query<{ promotion: unknown; reasons: Reason[]; version: number }>(
      `SELECT promotion, reasons, version FROM generated_promotions WHERE id = $1`,
      [promotionId],
    );
    const read = rows[0];
    if (read === undefined) throw new Error(`generated promotion ${promotionId} not found`);
    const result = await chatTurn({
      message: text,
      promotion: parseStoredPromotion(read.promotion),
      reasons: read.reasons,
      compliance,
      ...(deps.interpreter === undefined ? {} : { interpreter: deps.interpreter }),
    });
    turn = await inSavepoint(client, 'chat_turn', async () => {
      const locked = await client.query<{ version: number }>(
        `SELECT version FROM generated_promotions WHERE id = $1 FOR UPDATE`,
        [promotionId],
      );
      const now = locked.rows[0];
      if (now === undefined) throw new Error(`generated promotion ${promotionId} not found`);
      // A reply without a patch changes nothing, so it stands whatever changed meanwhile.
      if (result.patch !== undefined && now.version !== read.version) return undefined;
      await storeMessages(result.reply, result.patch);
      // The one write to the promotion: the output of applyPatch, and only when a patch applied.
      if (result.patch !== undefined && result.report !== undefined) {
        await client.query(
          `UPDATE generated_promotions
              SET promotion = $2, reasons = $3, updated_at = $4, version = version + 1
            WHERE id = $1`,
          [promotionId, JSON.stringify(result.promotion), JSON.stringify(result.reasons), deps.now],
        );
        await storeResult(client, promotionId, result.report, workspace.jurisdictions, deps);
      }
      return result;
    });
  }
  if (turn === undefined) {
    await storeMessages(CHANGED_MEANWHILE_REPLY, undefined);
  }

  const promotion = await loadGeneratedPromotion(client, promotionId, { ruleset: deps.ruleset });
  if (promotion === undefined) throw new Error(`generated promotion ${promotionId} vanished`);
  return {
    intent: turn?.intent ?? 'edit',
    reply: turn?.reply ?? CHANGED_MEANWHILE_REPLY,
    ...(turn?.patch === undefined ? {} : { patch: turn.patch }),
    promotion,
    messages: await loadChat(client, promotionId),
  };
}

/** Everything an AI chat turn starts from, read before the turn's own message is stored. */
export interface ChatSetup {
  readonly workspace: ChatWorkspace;
  readonly facts: ChatTurnFacts;
  /** The promotion version the turn read; a save checks it has not moved. */
  readonly version: number;
  /** The chat so far, oldest first, as plain text; each reply carries the drafts it showed. */
  readonly history: readonly HistoryMessage[];
}

/**
 * What the AI chat model is given for one turn (S10g spec §2): the operator's licences, products,
 * currency, the stance of the promotion's own batch, generation limits and the rules in play
 * (`ruleset`'s active rules of the licences held, plus own rules); the promotion with its
 * reasons, origin and current compliance report (none when stale or missing); the competitor
 * promotions on its comparison line; the chat history. Undefined for an unknown promotion. Reads
 * only: no transaction needed.
 */
export async function loadChatSetup(
  client: ClientBase,
  promotionId: string,
  deps: { readonly ruleset: Ruleset; readonly now: Date },
): Promise<ChatSetup | undefined> {
  if (!isId(promotionId)) return undefined;
  const { rows } = await client.query<{ version: number; stance: string | null }>(
    `SELECT p.version, b.settings ->> 'stance' AS stance
       FROM generated_promotions p JOIN generation_batches b ON b.id = p.batch_id
      WHERE p.id = $1`,
    [promotionId],
  );
  const read = rows[0];
  if (read === undefined) return undefined;
  // The stance this promotion was generated with; the newest batch's only when its own has none.
  const stance: Stance =
    read.stance === 'aggressive' || read.stance === 'conservative'
      ? read.stance
      : await loadSavedStance(client);
  const view = await loadGeneratedPromotion(client, promotionId, { ruleset: deps.ruleset });
  if (view === undefined) return undefined;
  const workspace = await requireWorkspace(client);
  const limits = await loadGenerationLimitsView(client);
  const held = workspace.jurisdictions.filter((j) => j !== INTERNAL);
  const rules = deps.ruleset.rules
    .filter(
      (r) =>
        r.status === 'active' && (r.jurisdiction === INTERNAL || held.includes(r.jurisdiction)),
    )
    .map((r) => ({ id: r.id, jurisdiction: r.jurisdiction, text: r.text }));
  const competitors = await loadCompetitorInputs(client, workspace, deps.now);
  return {
    workspace: {
      licences: workspace.jurisdictions,
      verticals: workspace.verticals,
      ...(limits.currency === undefined ? {} : { currency: limits.currency }),
      stance,
      limits: limits.limits,
      rules,
    },
    facts: {
      line: {
        vertical: view.origin.vertical,
        row: view.origin.row,
        form: view.origin.form,
        label: view.promotion.name,
        gap: view.origin.kind === 'gap',
      },
      own: [],
      offers: sameLineOffers(view.origin, competitors, workspace.verticals),
      draft: {
        promotion: view.promotion,
        reasons: view.reasons,
        origin: view.origin,
        report: shownCompliance(view.compliance),
      },
    },
    // The version is read before the promotion: a change in between is caught at the first save.
    version: read.version,
    history: (await loadChat(client, promotionId)).map((m) => ({
      role: m.role,
      text: historyText(m),
    })),
  };
}

/**
 * A stored message as the model reads it back. A reply's drafts go only through `draft_text`, never
 * into its text, so each draft follows the text in a marked block: on the next turn the model can
 * see what it drafted ("make that headline shorter").
 */
export function historyText(message: ChatMessage): string {
  const drafts = (message.drafts ?? []).map(
    (d) => `[Draft ${d.kind} shown to the operator]\n${d.text}`,
  );
  return [message.text, ...drafts].filter((part) => part !== '').join('\n\n');
}

/**
 * The operator's other promotions for the AI chat's lookups (S10g spec §3a): the own promotions
 * (website and document, with the source's name) and every generated promotion but `exceptId`,
 * newest first. A website promotion links the page the website reading read it from
 * (`sourceUrlOf`, as the compare drawer does); a generated one links its screen; a document has
 * no link. Each keeps only its components in `verticals`; one with none left is not listed
 * (CLAUDE.md rule 8). Reads only.
 */
export async function loadPromotionLibrary(
  client: ClientBase,
  exceptId: string,
  verticals: readonly Vertical[],
): Promise<LibraryPromotion[]> {
  const own = await client.query<{
    id: string;
    source: 'website' | 'document';
    name: string | null;
    promotion: unknown;
  }>(
    `SELECT p.id, p.source, s.name, p.promotion
       FROM own_promotions p
       LEFT JOIN own_sources s ON s.id = p.source_ref AND s.kind = p.source
      ORDER BY p.id COLLATE "C"`,
  );
  const generated = await client.query<{ id: string; promotion: unknown; origin: Origin }>(
    `SELECT id::text AS id, promotion, origin FROM generated_promotions
      WHERE id::text <> $1
      ORDER BY id DESC`,
    [exceptId],
  );
  const website = await loadState(client, OWN_WEBSITE_ID);
  const pageOf = (id: string): string | undefined => {
    const record = website.promotions.find((r) => r.id === id);
    return record === undefined ? undefined : sourceUrlOf(record, website.pages);
  };
  const out: LibraryPromotion[] = [];
  for (const row of own.rows) {
    const promotion = inActiveVerticals(parseStoredPromotion(row.promotion), verticals);
    if (promotion === undefined) continue;
    const link = row.source === 'website' ? pageOf(row.id) : undefined;
    out.push({
      ref: `own:${row.id}`,
      source: row.source === 'website' ? 'own_website' : 'own_document',
      ...(row.name === null ? {} : { where: row.name }),
      ...(link === undefined ? {} : { link }),
      promotion,
    });
  }
  for (const row of generated.rows) {
    const promotion = inActiveVerticals(parseStoredPromotion(row.promotion), verticals);
    if (promotion === undefined) continue;
    out.push({
      ref: `generated:${row.id}`,
      source: 'generated',
      // Its line page, on the draft tab (S10h: /generate/<id> is gone).
      link: `/compare/${row.origin.vertical}/${row.origin.row}/${row.origin.form}?tab=draft`,
      promotion,
    });
  }
  return out;
}

/** Stores the operator's message at the start of an AI chat turn (spec §5). */
export async function storeUserMessage(
  client: ClientBase,
  promotionId: string,
  text: string,
  now: Date,
): Promise<void> {
  await client.query(
    `INSERT INTO generation_chat_messages (promotion_id, role, text, created_at)
     VALUES ($1, 'user', $2, $3)`,
    [promotionId, text.trim(), now],
  );
}

/** Said to the model when the promotion changed since the turn last read it. */
const CHANGED_MEANWHILE =
  'Not saved: the promotion was changed by someone else since this turn read it. Nothing changed. Tell the operator to look at the new values.';

/**
 * Saves one change the AI chat proposed (spec §5), in its own short transaction under the
 * re-check lock with the latest ruleset (`withLatestRuleset`): lock the row, compare its version
 * with `expectedVersion`, apply the patch through `applyPatch` (the one write path, decision 32),
 * record the edit in the reasons, re-check, and write the promotion, reasons and result. Returns
 * the promotion as stored with its current result; `changed_meanwhile` or `invalid` write nothing.
 * It throws only from inside the transaction, so a throw means nothing was written.
 */
export async function commitChatPatch(
  client: ClientBase,
  promotionId: string,
  patch: Patch,
  expectedVersion: number,
  now: Date,
  /** Apply from the calculator (S10i) takes this path too; its edits say so. */
  via?: 'calculator',
): Promise<CommitResult> {
  return withLatestRuleset(client, async (ruleset) => {
    const { rows } = await client.query<{ promotion: unknown; reasons: Reason[]; version: number }>(
      `SELECT promotion, reasons, version FROM generated_promotions WHERE id = $1 FOR UPDATE`,
      [promotionId],
    );
    const row = rows[0];
    if (row === undefined) throw new Error(`generated promotion ${promotionId} not found`);
    if (row.version !== expectedVersion) {
      return { ok: false, reason: 'changed_meanwhile', message: CHANGED_MEANWHILE };
    }
    const workspace = await requireWorkspace(client);
    const recheck: RecheckDeps = { ruleset, today: now.toISOString().slice(0, 10), now };
    const before = parseStoredPromotion(row.promotion);
    const trial = await tryPatch(before, row.reasons, patch, rulesOf(workspace, recheck));
    if (!trial.ok) return { ok: false, reason: 'invalid', message: trial.message };
    const updated = await client.query<{ version: number }>(
      `UPDATE generated_promotions
          SET promotion = $2, reasons = $3, updated_at = $4, version = version + 1
        WHERE id = $1 RETURNING version`,
      [
        promotionId,
        JSON.stringify(trial.promotion),
        JSON.stringify(recordEdits(row.reasons, patch, before, via)),
        now,
      ],
    );
    await storeResult(client, promotionId, trial.report, workspace.jurisdictions, recheck);
    // Read back: what the screen shows is what was stored, never built from the reply.
    const stored = await loadGeneratedPromotion(client, promotionId, { ruleset });
    const version = updated.rows[0]?.version;
    if (stored === undefined || version === undefined) {
      throw new Error(`generated promotion ${promotionId} vanished`);
    }
    return {
      ok: true,
      version,
      promotion: stored.promotion,
      reasons: stored.reasons,
      report: shownCompliance(stored.compliance),
    };
  });
}

/**
 * Puts notices on one stored chat message: the rule-based chat's reply says why it answered
 * (no AI, or a spending limit reached), so a reload shows it again.
 */
export async function storeMessageNotices(
  client: ClientBase,
  messageId: string,
  notices: readonly { kind: NoticeKind; detail?: string }[],
): Promise<void> {
  await client.query(`UPDATE generation_chat_messages SET notices = $2 WHERE id = $1`, [
    messageId,
    JSON.stringify(notices),
  ]);
}

/** Absent when empty, so loadChat leaves the field out. */
const jsonOrNull = (list: readonly unknown[]): string | null =>
  list.length === 0 ? null : JSON.stringify(list);

/**
 * Stores the assistant's message at the end of an AI chat turn (spec §5): its text, the ops it
 * saved (merged), steps, reasoning summary, drafts, notices, how it ended and the model. The text,
 * reasoning and drafts are chat content only, never promotion content.
 */
export async function storeAssistantMessage(
  client: ClientBase,
  promotionId: string,
  result: AgentTurnResult,
  now: Date,
): Promise<void> {
  await client.query(
    `INSERT INTO generation_chat_messages
       (promotion_id, role, text, patch, steps, thinking, drafts, notices, status, model, created_at)
     VALUES ($1, 'assistant', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      promotionId,
      result.text,
      result.patch === undefined ? null : JSON.stringify(result.patch),
      jsonOrNull(result.steps),
      result.thinking === '' ? null : result.thinking,
      jsonOrNull(result.drafts),
      jsonOrNull(result.notices),
      result.status,
      result.model ?? null,
      now,
    ],
  );
}
