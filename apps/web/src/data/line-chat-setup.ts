/**
 * Everything a line chat turn starts from (S10h spec §7.2): the workspace part of the system
 * prompt, the line's facts (the line, the operator's and the competitors' promotions on it, the
 * draft with its reasons, origin and current compliance), the draft's version and the chat so far.
 * Read before the turn's own message is stored. Reads only. Server-only. Relative imports only in
 * this folder.
 */
import type { Ruleset } from '@betpromo/compliance';
import { INTERNAL } from '@betpromo/compliance';
import type { ChatTurnFacts, ChatWorkspace, HistoryMessage } from '@betpromo/generation';
import type { ClientBase } from 'pg';
import { shownCompliance } from './generated-compliance.ts';
import { loadGenerationLimitsView } from './generation-limits.ts';
import { historyText, loadGeneratedPromotion, loadSavedStance } from './generation-store.ts';
import { loadLineChat } from './line-chat-store.ts';
import { loadLineDrafts } from './line-drafts.ts';
import type { LineKey } from './line-view.ts';
import { loadLineView } from './line-view.ts';
import { loadWorkspace } from './workspace.ts';

export interface LineChatSetup {
  readonly workspace: ChatWorkspace;
  readonly facts: ChatTurnFacts;
  /** The line's draft id and the version the turn read; absent while the line has no draft. */
  readonly draft?: { readonly id: string; readonly version: number };
  readonly history: readonly HistoryMessage[];
}

/** The setup, or undefined when there is no workspace or the line page would not open. */
export async function loadLineChatSetup(
  client: ClientBase,
  key: LineKey,
  deps: { readonly ruleset: Ruleset; readonly now: Date },
): Promise<LineChatSetup | undefined> {
  const workspace = await loadWorkspace(client);
  if (workspace === undefined) return undefined;
  const view = await loadLineView(client, workspace, key, deps.now, {
    // Read only: results are judged against the turn's ruleset, never re-checked here.
    drafts: (c, w) => loadLineDrafts(c, w, { ruleset: deps.ruleset }),
  });
  if (view === undefined) return undefined;

  const held = workspace.jurisdictions.filter((j) => j !== INTERNAL);
  const rules = deps.ruleset.rules
    .filter(
      (r) =>
        r.status === 'active' && (r.jurisdiction === INTERNAL || held.includes(r.jurisdiction)),
    )
    .map((r) => ({ id: r.id, jurisdiction: r.jurisdiction, text: r.text }));
  const limits = await loadGenerationLimitsView(client);

  let draft: ChatTurnFacts['draft'];
  let version: { id: string; version: number } | undefined;
  if (view.draft !== undefined) {
    const stored = await loadGeneratedPromotion(client, view.draft.id, { ruleset: deps.ruleset });
    const { rows } = await client.query<{ version: number }>(
      `SELECT version FROM generated_promotions WHERE id = $1`,
      [view.draft.id],
    );
    const v = rows[0]?.version;
    if (stored !== undefined && v !== undefined) {
      draft = {
        promotion: stored.promotion,
        reasons: stored.reasons,
        origin: stored.origin,
        report: shownCompliance(stored.compliance),
      };
      version = { id: stored.id, version: v };
    }
  }

  return {
    workspace: {
      licences: workspace.jurisdictions,
      verticals: workspace.verticals,
      ...(limits.currency === undefined ? {} : { currency: limits.currency }),
      stance: await loadSavedStance(client),
      limits: limits.limits,
      rules,
    },
    facts: {
      line: { ...view.key, label: view.label, gap: view.gap },
      own: view.you.promotions.map((p) => ({
        ref: `own:${p.id}`,
        name: p.name,
        ...(p.sourceUrl === undefined ? {} : { link: p.sourceUrl }),
        promotion: p.promotion,
      })),
      offers: view.competitors.flatMap((c) =>
        c.promotions.map((p) => ({
          ref: `competitor:${p.id}`,
          competitor: c.label,
          ...(p.sourceUrl === undefined ? {} : { link: p.sourceUrl }),
          promotion: p.promotion,
        })),
      ),
      ...(draft === undefined ? {} : { draft }),
    },
    ...(version === undefined ? {} : { draft: version }),
    history: (await loadLineChat(client, key)).map((m) => ({
      role: m.role,
      text: historyText(m),
    })),
  };
}
