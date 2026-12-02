'use server';

import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { Origin, Reason } from '@betpromo/generation';
import { currentUser } from '@/auth/current.ts';
import { shownCompliance } from '@/data/generated-compliance.ts';
import type { ChatMessage } from '@/data/generation-store.ts';
import { loadGeneratedPromotion, recheckStaleForScreens } from '@/data/generation-store.ts';
import { loadLineChat } from '@/data/line-chat-store.ts';
import { loadLineDrafts } from '@/data/line-drafts.ts';
import { parseLineKey } from '@/data/line-view.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';

/** The line's draft as its tab shows it. */
export interface LineDraftScreen {
  readonly id: string;
  readonly origin: Origin;
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  readonly report: ComplianceReport | undefined;
}

export interface LineScreen {
  readonly draft?: LineDraftScreen;
  readonly messages: readonly ChatMessage[];
}

/**
 * The line page's live part read again after a chat turn (S10h): the line's draft with its current
 * compliance (stale results checked again first, mechanical rules only) and the line's chat.
 * Undefined when signed out, for a line that is not one of the operator's, or on a failure.
 */
export async function loadLineScreenAction(params: unknown): Promise<LineScreen | undefined> {
  if ((await currentUser()) === undefined) return undefined;
  const raw = params as { vertical?: unknown; row?: unknown; form?: unknown } | null;
  if (
    typeof raw?.vertical !== 'string' ||
    typeof raw.row !== 'string' ||
    typeof raw.form !== 'string'
  )
    return undefined;
  const client = await dbPool().connect();
  try {
    const workspace = await loadWorkspace(client);
    if (workspace === undefined) return undefined;
    const key = parseLineKey(
      { vertical: raw.vertical, row: raw.row, form: raw.form },
      workspace.verticals,
    );
    if (key === undefined) return undefined;
    const ruleset = await recheckStaleForScreens(client, new Date());
    const drafts = await loadLineDrafts(client, workspace, { ruleset });
    const line = drafts[key.vertical]?.[`${key.row}:${key.form}`];
    const view =
      line === undefined ? undefined : await loadGeneratedPromotion(client, line.id, { ruleset });
    return {
      ...(view === undefined
        ? {}
        : {
            draft: {
              id: view.id,
              origin: view.origin,
              promotion: view.promotion,
              reasons: view.reasons,
              report: shownCompliance(view.compliance),
            },
          }),
      messages: await loadLineChat(client, key),
    };
  } catch (error) {
    console.error('loadLineScreenAction failed', error);
    return undefined;
  } finally {
    client.release();
  }
}
