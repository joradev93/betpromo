/**
 * One comparison line as the line page shows it (S10h, spec `2026-12-02-line-page-design.md`
 * §2 goals 1–4 and 9, §7.3a, §7.3b): every promotion on the line, by party, each with the
 * components that compute to it; the line's newest draft; and whether a competitor promotion on the
 * line changed, joined or left after that draft's last update.
 *
 * The line comes from the same comparison /compare builds (`loadCompareView`), so the page never
 * disagrees with the table. A line /compare no longer shows still opens while it has a draft or a
 * chat (`onCompare: false`). Server-only. Relative imports only in this folder.
 */
import type { Form, Presence } from '@betpromo/compare';
import type { ParsedPromotion, RuleRowId, Vertical } from '@betpromo/domain';
import { LOGIC_QUESTIONS, ROWS, ROW_NAMES, VERTICALS, rowOf } from '@betpromo/domain';
import type { ClientBase } from 'pg';
import { loadCompareView } from './compare-view.ts';
import { hasLineChat } from './line-chat-store.ts';
import type { LineDraft, LineDrafts } from './line-drafts.ts';
import { loadScreenLineDrafts } from './line-drafts.ts';
import type { DrawerPromotion } from './promotion-source.ts';
import type { Workspace } from './workspace.ts';

export interface LineKey {
  readonly vertical: Vertical;
  readonly row: RuleRowId;
  readonly form: Form;
}

const ROW_IDS: ReadonlySet<string> = new Set(ROWS.map((r) => r.id));
const FORMS: ReadonlySet<string> = new Set([...LOGIC_QUESTIONS.reward_form, 'not_stated']);

/**
 * The line a page address names, or undefined: an unknown or non-comparison row, an unknown form,
 * `multi` (never a line of its own), or a vertical the operator does not run.
 */
export function parseLineKey(
  params: { readonly vertical: string; readonly row: string; readonly form: string },
  active: readonly Vertical[],
): LineKey | undefined {
  const { vertical, row, form } = params;
  if (!(VERTICALS as readonly string[]).includes(vertical) || vertical === 'multi')
    return undefined;
  if (!active.includes(vertical as Vertical)) return undefined;
  if (!ROW_IDS.has(row) || !FORMS.has(form)) return undefined;
  return { vertical: vertical as Vertical, row: row as RuleRowId, form: form as Form };
}

/** The line page of a line, with a tab when given. */
export function lineHref(key: LineKey, tab?: string): string {
  const path = `/compare/${key.vertical}/${key.row}/${key.form}`;
  return tab === undefined ? path : `${path}?tab=${encodeURIComponent(tab)}`;
}

/** `${row}:${form}`, the key /compare gives a line (`Line.key`). */
export const lineKeyText = (key: LineKey): string => `${key.row}:${key.form}`;

/**
 * The components of a promotion that compute to the line: its vertical (or `multi`, which /compare
 * counts on every vertical), its row (`rowOf`) and its reward form, as `coverage.ts` places them.
 */
export function componentsOnLine(promotion: ParsedPromotion, key: LineKey): number[] {
  return promotion.components.flatMap((c, i) => {
    if (c.vertical !== key.vertical && c.vertical !== 'multi') return [];
    const form = c.logic.reward_form?.value ?? 'not_stated';
    return rowOf(c.logic) === key.row && form === key.form ? [i] : [];
  });
}

/**
 * True when every part of the promotion on the line is one option of a choice the player makes
 * (`choice_group`): the offer is on the line only as an option (user test 8: a welcome offer whose
 * player picks one of three packages counted as three lines, two of them gaps).
 */
export function onlyAsOption(promotion: ParsedPromotion, key: LineKey): boolean {
  const on = componentsOnLine(promotion, key);
  return on.length > 0 && on.every((i) => promotion.components[i]?.choice_group !== undefined);
}

/**
 * The games the promotion's components on the line state (their eligible games and game name),
 * each once, in the order stated. Nothing is inferred: a component that names no game adds none
 * (second user test, 2026-12-02).
 */
export function gamesOnLine(promotion: ParsedPromotion, onLine: readonly number[]): string[] {
  const out: string[] = [];
  for (const i of onLine) {
    const c = promotion.components[i] as unknown as Readonly<Record<string, unknown>> | undefined;
    const stated = [
      ...((c?.['eligible_games'] as readonly string[] | undefined) ?? []),
      ...(typeof c?.['game_name'] === 'string' ? [c['game_name']] : []),
    ];
    for (const g of stated) if (!out.includes(g)) out.push(g);
  }
  return out;
}

const gameKey = (game: string): string => game.trim().toLowerCase();

/**
 * The parties' games when two parties on the line name games and share none (owner decision,
 * 2026-12-02: a line groups offers by how they work, not by game, so warn when the games differ).
 * Undefined when fewer than two parties name a game, or every two of them share one.
 */
export function gameWarning(
  parties: readonly Pick<LineParty, 'label' | 'promotions'>[],
): { readonly label: string; readonly games: readonly string[] }[] | undefined {
  const named = parties.flatMap((p) => {
    const games: string[] = [];
    for (const lp of p.promotions) {
      for (const g of gamesOnLine(lp.promotion, lp.onLine)) if (!games.includes(g)) games.push(g);
    }
    return games.length === 0 ? [] : [{ label: p.label, games }];
  });
  const shareNone = named.some((a, i) =>
    named.slice(i + 1).some((b) => !a.games.some((g) => b.games.map(gameKey).includes(gameKey(g)))),
  );
  return named.length >= 2 && shareNone ? named : undefined;
}

export interface LinePromotion extends DrawerPromotion {
  /** The indexes of its components on this line. */
  readonly onLine: readonly number[];
}

export interface LineParty {
  /** `'you'` or the competitor id. */
  readonly id: string;
  /** `'You'` or the competitor's domain. */
  readonly label: string;
  /** A competitor's presence in the line's vertical; absent for the operator. */
  readonly presence?: Presence;
  readonly promotions: readonly LinePromotion[];
}

export interface LineView {
  readonly key: LineKey;
  readonly label: string;
  readonly gap: boolean;
  /** False when /compare no longer shows the line (spec §7.3b). */
  readonly onCompare: boolean;
  readonly you: LineParty;
  readonly competitors: readonly LineParty[];
  readonly draft?: LineDraft;
  /** A competitor promotion on the line changed, joined or left after the draft's last update. */
  readonly competitorsChangedAfterDraft: boolean;
}

const FORM_LABEL = (form: Form): string => form.replace('_', ' ');

export interface LineViewDeps {
  /** The line drafts; `loadScreenLineDrafts` (re-checks stale results first) by default. */
  readonly drafts?: (client: ClientBase, workspace: Workspace, now: Date) => Promise<LineDrafts>;
  /** Whether the line has a chat; `hasLineChat` by default. */
  readonly hasChat?: (client: ClientBase, key: LineKey) => Promise<boolean>;
}

/**
 * The line, or undefined when /compare does not show it and it has no draft and no chat. Reads
 * the comparison, the drafts (whose stale results are checked again, as /compare does) and the
 * change log.
 */
export async function loadLineView(
  client: ClientBase,
  workspace: Workspace,
  key: LineKey,
  now: Date,
  deps: LineViewDeps = {},
): Promise<LineView | undefined> {
  const view = await loadCompareView(client, workspace, now);
  const table = view.result.tables.find((t) => t.vertical === key.vertical);
  const line = table?.lines.find((l) => l.key === lineKeyText(key));
  const drafts = await (deps.drafts ?? loadScreenLineDrafts)(client, workspace, now);
  const draft = drafts[key.vertical]?.[lineKeyText(key)];
  if (
    line === undefined &&
    draft === undefined &&
    !(await (deps.hasChat ?? hasLineChat)(client, key))
  )
    return undefined;

  const partyPromotions = (party: string): LinePromotion[] => {
    const ids = line?.promotionIds[party] ?? [];
    const byId = view.promotions[party] ?? {};
    return ids.flatMap((id) => {
      const p = byId[id];
      return p === undefined ? [] : [{ ...p, onLine: componentsOnLine(p.promotion, key) }];
    });
  };
  const competitors: LineParty[] = view.competitors.map((c) => {
    const presence = c.presence[key.vertical];
    return {
      id: c.id,
      label: c.domain,
      ...(presence === undefined ? {} : { presence }),
      promotions: partyPromotions(c.id),
    };
  });

  return {
    key,
    label: line?.label ?? `${ROW_NAMES[key.row]} · ${FORM_LABEL(key.form)}`,
    gap: table?.gaps.includes(lineKeyText(key)) ?? false,
    onCompare: line !== undefined,
    you: { id: 'you', label: 'You', promotions: partyPromotions('you') },
    competitors,
    ...(draft === undefined ? {} : { draft }),
    competitorsChangedAfterDraft:
      draft === undefined
        ? false
        : await changedAfter(
            client,
            key,
            view.competitors.map((c) => c.id),
            draft.id,
          ),
  };
}

/**
 * Whether a compared competitor's promotion on the line changed (or left: its last change is
 * recorded too) or joined the line after the draft's last update. Judged on each promotion's stored
 * fields, so one that left the line still counts by the line it was on.
 */
async function changedAfter(
  client: ClientBase,
  key: LineKey,
  competitorIds: readonly string[],
  draftId: string,
): Promise<boolean> {
  if (competitorIds.length === 0) return false;
  const { rows } = await client.query<{ promotion: ParsedPromotion; changed: boolean }>(
    `SELECT cp.promotion,
            (cp.first_seen > d.updated_at OR EXISTS (
               SELECT 1 FROM promotion_changes pc
                WHERE pc.competitor_id = cp.competitor_id AND pc.promotion_id = cp.id
                  AND pc.recorded_at > d.updated_at)) AS changed
       FROM competitor_promotions cp, generated_promotions d
      WHERE d.id = $1 AND cp.competitor_id = ANY($2::text[]) AND cp.promotion IS NOT NULL`,
    [draftId, [...competitorIds]],
  );
  return rows.some((r) => r.changed && componentsOnLine(r.promotion, key).length > 0);
}
