/**
 * "Your draft" on /compare (backlog items 8 and 9): the newest generated promotion of each
 * comparison line, from any source ("Generate" on a /compare row or the line chat; earlier /generate batches too). A draft is
 * linked to its line by the origin stored with it (`generated_promotions.origin`: vertical, row,
 * form), so no other table is needed. The newest is the last created (ties: the later insert); a
 * chat edit does not make a draft newer.
 *
 * A draft carries its compliance result only while it is current: made under the given ruleset
 * and today's licences, and not before the draft's last edit — the test `recheckStaleGenerated`
 * runs in SQL (generation-store.ts). A stale result is never shown as the current one
 * (CLAUDE.md rule 7); the screen re-checks stale results before it reads
 * (`recheckStaleForScreens`). Server-only. Relative imports only in this folder.
 */
import type { ComplianceReport, Ruleset } from '@betpromo/compliance';
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import type { BaseRef, Origin, Patch, Reason, TargetLine } from '@betpromo/generation';
import { draftFromBase, parseTargetLine } from '@betpromo/generation';
import type { ClientBase } from 'pg';
import { shownCompliance } from './generated-compliance.ts';
import type { CurrentRules, GeneratedPromotionView, GenerationDeps } from './generation-store.ts';
import {
  createLineBatch,
  generatorDraft,
  recheckStaleForScreens,
  storeChatDraft,
  storedVersion,
} from './generation-store.ts';
import { loadGenerationLimits } from './generation-limits.ts';
import { loadCompareView } from './compare-view.ts';
import type { LineKey } from './line-view.ts';
import { parseStoredPromotion } from './own.ts';
import { currentRuleset } from './ruleset.ts';
import type { Workspace } from './workspace.ts';
import { loadWorkspace } from './workspace.ts';

/** One draft as the /compare drawer shows it. */
export interface LineDraft {
  /** The `generated_promotions` id. */
  readonly id: string;
  readonly origin: Origin;
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  /** Undefined when there is no current result: shown as not checked yet, never as passed. */
  readonly report: ComplianceReport | undefined;
  readonly createdAt: string;
}

/** Vertical → line key (`${row}:${form}`, as `Line.key`) → the newest draft of that line. */
export type LineDrafts = Readonly<Partial<Record<Vertical, Readonly<Record<string, LineDraft>>>>>;

/** A stored generated promotion as a line draft, with its result only if current. */
export function toLineDraft(view: GeneratedPromotionView): LineDraft {
  return {
    id: view.id,
    origin: view.origin,
    promotion: view.promotion,
    reasons: view.reasons,
    report: shownCompliance(view.compliance),
    createdAt: view.createdAt,
  };
}

/** Stored as a set: sorted, without repeats (as generation-store.ts stores jurisdictions). */
const asStored = (jurisdictions: readonly string[]): string[] => [...new Set(jurisdictions)].sort();

/**
 * The newest draft of every line of the workspace's products, in one query. `current.ruleset` is
 * the ruleset a result must have been made under to be shown (the one `recheckStaleForScreens`
 * returns).
 */
export async function loadLineDrafts(
  client: ClientBase,
  workspace: Workspace,
  current: CurrentRules,
): Promise<LineDrafts> {
  const { rows } = await client.query<{
    id: string;
    origin: Origin;
    promotion: unknown;
    reasons: Reason[];
    created_at: Date;
    report: ComplianceReport | null;
    current: boolean | null;
  }>(
    `SELECT DISTINCT ON (p.origin ->> 'vertical', p.origin ->> 'row', p.origin ->> 'form')
            p.id::text AS id, p.origin, p.promotion, p.reasons, p.created_at, r.report,
            (r.ruleset_version = $2
               AND r.jurisdictions = $3::jsonb
               AND r.checked_at >= p.updated_at) AS current
       FROM generated_promotions p
       LEFT JOIN generated_compliance_results r ON r.promotion_id = p.id
      WHERE p.origin ->> 'vertical' = ANY($1::text[])
      ORDER BY p.origin ->> 'vertical', p.origin ->> 'row', p.origin ->> 'form',
               p.created_at DESC, p.id DESC`,
    [
      [...workspace.verticals],
      storedVersion(current.ruleset),
      JSON.stringify(asStored(workspace.jurisdictions)),
    ],
  );
  const drafts: Partial<Record<Vertical, Record<string, LineDraft>>> = {};
  for (const row of rows) {
    const { vertical, row: line, form } = row.origin;
    const byLine = drafts[vertical] ?? {};
    byLine[`${line}:${form}`] = {
      id: row.id,
      origin: row.origin,
      promotion: parseStoredPromotion(row.promotion),
      reasons: row.reasons,
      report: row.current === true && row.report !== null ? row.report : undefined,
      createdAt: row.created_at.toISOString(),
    };
    drafts[vertical] = byLine;
  }
  return drafts;
}

export interface ScreenDraftDeps {
  /** Checks stale results again and returns the ruleset used; `recheckStaleForScreens` by default. */
  readonly recheck?: (client: ClientBase, now: Date) => Promise<Ruleset>;
  /** The ruleset to judge results against when the re-check failed; the workspace's by default. */
  readonly fallback?: (client: ClientBase) => Promise<Ruleset>;
  /** Where a failed re-check is reported; the server log by default. */
  readonly log?: (error: unknown) => void;
}

/**
 * The line drafts as /compare reads them: stale results are checked again first
 * (mechanical rules, no model call), so a draft's compliance is current. The re-check writes; if it
 * fails, the comparison still loads: the failure is logged and the drafts are read against the
 * workspace ruleset, so a stale result shows as not checked yet, never as the current one.
 */
export async function loadScreenLineDrafts(
  client: ClientBase,
  workspace: Workspace,
  now: Date,
  deps: ScreenDraftDeps = {},
): Promise<LineDrafts> {
  const recheck = deps.recheck ?? recheckStaleForScreens;
  let ruleset: Ruleset;
  try {
    ruleset = await recheck(client, now);
  } catch (error) {
    (deps.log ?? ((e: unknown) => console.error('re-checking drafts for /compare failed', e)))(
      error,
    );
    ruleset = await (deps.fallback ?? currentRuleset)(client);
  }
  return loadLineDrafts(client, workspace, { ruleset });
}

/** "Generate" was asked for a line that already has a draft (S10h: one draft per line). */
export class AlreadyDraftedError extends Error {
  constructor(line: string) {
    super(`the line ${line} already has a draft`);
    this.name = 'AlreadyDraftedError';
  }
}

/**
 * Holds the line until the caller's transaction ends, so two requests that make the line's draft
 * at once (Generate, the chat) run one after the other.
 */
async function lockLine(client: ClientBase, key: TargetLine): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
    `line-draft:${key.vertical}:${key.row}:${key.form}`,
  ]);
}

/** Whether any draft of the line is stored. */
async function hasDraft(client: ClientBase, key: TargetLine): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM generated_promotions
      WHERE origin ->> 'vertical' = $1 AND origin ->> 'row' = $2 AND origin ->> 'form' = $3
      LIMIT 1`,
    [key.vertical, key.row, key.form],
  );
  return rows.length > 0;
}

/** "Generate" was asked for a line that is not a gap (the operator covers it, or no one does). */
export class NotAGapError extends Error {
  constructor(line: string) {
    super(`the line ${line} is not a gap`);
    this.name = 'NotAGapError';
  }
}

/**
 * One draft for a gap line ("Generate" on a /compare gap row): a one-line batch
 * (`createLineBatch`), kept only when the generator drafted it as a gap. Otherwise it throws
 * `NotAGapError`, so the caller's transaction (`withLatestRuleset` in the app) rolls back and
 * nothing is stored: a line the operator already covers never gets a "Your draft" from here.
 */
export async function createGapDraft(
  client: ClientBase,
  rawLine: unknown,
  deps: GenerationDeps,
): Promise<GeneratedPromotionView> {
  // One draft per line (S10h): a stale page or a second tab never adds another.
  const line = parseTargetLine(rawLine);
  await lockLine(client, line);
  if (await hasDraft(client, line)) {
    throw new AlreadyDraftedError(`${line.vertical} · ${line.row} · ${line.form}`);
  }
  const batch = await createLineBatch(client, line, deps);
  const view = batch.promotions[0];
  if (view === undefined) throw new Error(`batch ${batch.id} holds no promotion`);
  if (view.origin.kind !== 'gap') {
    const { vertical, row, form } = view.origin;
    throw new NotAGapError(`${vertical} · ${row} · ${form}`);
  }
  return view;
}

const ALREADY_A_DRAFT =
  'This line already has a draft. Change it in the chat; a line never gets a second draft.';
const NOT_ON_LINE = 'That promotion is not on this line, so it cannot be the base of its draft.';
const OWN_FIRST =
  'A promotion of yours is on this line: the draft must start from one of yours, not from a competitor.';
const NOT_A_GAP_LINE =
  'The generated draft exists only for a gap line. Start from your promotion on this line instead.';

/**
 * The line's draft made in the AI chat (S10h spec §2 goals 7–8, §7.2–§7.3): from a base on the
 * line with the discussed change (`draftFromBase`), stored like every draft. Refused, storing
 * nothing, when the line already has a draft, the base is not on the line, a competitor base is
 * named while an own promotion is on the line, or the generator on a line that is not a gap.
 * Runs inside the caller's transaction (`withLatestRuleset` in the app); a lock per line makes two
 * turns that race store one draft only.
 */
export async function createChatDraft(
  client: ClientBase,
  key: LineKey,
  input: { readonly base: string; readonly patch: Patch },
  deps: GenerationDeps,
): Promise<
  | { readonly ok: true; readonly view: GeneratedPromotionView }
  | { readonly ok: false; readonly message: string }
> {
  await lockLine(client, key);
  if (await hasDraft(client, key)) return { ok: false, message: ALREADY_A_DRAFT };

  const workspace = await loadWorkspace(client);
  if (workspace === undefined) throw new Error('no workspace: set up the operator first');
  const view = await loadCompareView(client, workspace, deps.now);
  const table = view.result.tables.find((t) => t.vertical === key.vertical);
  const line = table?.lines.find((l) => l.key === `${key.row}:${key.form}`);
  const gap = table?.gaps.includes(`${key.row}:${key.form}`) ?? false;
  const ownIds = line?.promotionIds['you'] ?? [];
  const coveredBy = view.competitors.filter((c) => line?.cells[c.id] === 'covered').length;

  let base: ParsedPromotion;
  let ref: BaseRef;
  let baseReasons: readonly Reason[] | undefined;
  if (input.base === 'generator') {
    if (!gap) return { ok: false, message: NOT_A_GAP_LINE };
    const generated = await generatorDraft(client, key, deps);
    base = generated.promotion;
    baseReasons = generated.reasons;
    ref = { party: 'generator', label: 'generator' };
  } else if (input.base.startsWith('own:')) {
    const id = input.base.slice('own:'.length);
    const own = ownIds.includes(id) ? view.promotions['you']?.[id] : undefined;
    if (own === undefined) return { ok: false, message: NOT_ON_LINE };
    base = own.promotion;
    ref = { party: 'own', promotion_id: id, promotion_name: own.name, label: 'you' };
  } else {
    if (ownIds.length > 0) return { ok: false, message: OWN_FIRST };
    const id = input.base.slice('competitor:'.length);
    const party = view.competitors.find((c) => line?.promotionIds[c.id]?.includes(id));
    const found = party === undefined ? undefined : view.promotions[party.id]?.[id];
    if (party === undefined || found === undefined) return { ok: false, message: NOT_ON_LINE };
    base = found.promotion;
    ref = {
      party: 'competitor',
      promotion_id: id,
      promotion_name: found.name,
      label: party.domain,
    };
  }

  const made = draftFromBase({
    base,
    ref,
    line: key,
    patch: input.patch,
    coveredBy,
    ...(baseReasons === undefined ? {} : { baseReasons }),
    limits: await loadGenerationLimits(client),
    rules: {
      ruleset: deps.ruleset,
      jurisdictions: workspace.jurisdictions,
      observedOn: deps.today,
    },
  });
  if ('refused' in made) return { ok: false, message: made.refused };
  return { ok: true, view: await storeChatDraft(client, key, made, deps) };
}
