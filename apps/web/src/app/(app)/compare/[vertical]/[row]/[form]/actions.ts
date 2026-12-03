'use server';

import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { Origin, Reason } from '@betpromo/generation';
import { currentUser } from '@/auth/current.ts';
import { shownCompliance } from '@/data/generated-compliance.ts';
import type { ChatMessage } from '@/data/generation-store.ts';
import {
  commitChatPatch,
  loadGeneratedPromotion,
  recheckStaleForScreens,
} from '@/data/generation-store.ts';
import {
  loadLineChat,
  storeLineAssistantMessage,
  storeLineUserMessage,
} from '@/data/line-chat-store.ts';
import { loadLineDrafts } from '@/data/line-drafts.ts';
import { parseLineKey } from '@/data/line-view.ts';
import { currentRuleset } from '@/data/ruleset.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { SIGNED_OUT } from '@/app/(app)/generate/copy.ts';
import { parseApplyInput, patchOf, stillAsSeen } from './apply-input.ts';
import { APPLY_CHANGED, APPLY_DONE, APPLY_FAILED, LINE_NOT_FOUND } from './copy.ts';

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

/** The calculator's Apply: refused, with the reason in plain words. */
export type ApplyResult = { readonly ok: true } | { readonly ok: false; readonly message: string };

/**
 * Apply from the calculator (owner decision, 2026-12-03, amending decision 32): the values the
 * manager tried change the line's draft the chat's way. The manager's message and the reply are
 * stored in the line chat; `commitChatPatch` saves the change, writes the terms again and checks
 * compliance and the generation limits again. No model is called. A draft that changed since the
 * calculator opened is refused, never overwritten.
 */
export async function applyCalculatorAction(raw: unknown): Promise<ApplyResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  const input = parseApplyInput(raw);
  if (input === undefined) return { ok: false, message: APPLY_FAILED };
  const client = await dbPool().connect();
  try {
    const workspace = await loadWorkspace(client);
    if (workspace === undefined) return { ok: false, message: APPLY_FAILED };
    const key = parseLineKey(input, workspace.verticals);
    if (key === undefined) return { ok: false, message: LINE_NOT_FOUND };
    const ruleset = await currentRuleset(client);
    const drafts = await loadLineDrafts(client, workspace, { ruleset });
    if (drafts[key.vertical]?.[`${key.row}:${key.form}`]?.id !== input.draftId) {
      return { ok: false, message: APPLY_CHANGED };
    }
    const { rows } = await client.query<{ promotion: unknown; version: number }>(
      `SELECT promotion, version FROM generated_promotions WHERE id = $1`,
      [input.draftId],
    );
    const row = rows[0];
    if (row === undefined) return { ok: false, message: APPLY_CHANGED };
    if (!stillAsSeen(row.promotion as { components: unknown[] }, input.changes)) {
      return { ok: false, message: APPLY_CHANGED };
    }
    const now = new Date();
    const patch = patchOf(input.changes);
    await storeLineUserMessage(client, key, input.message, now);
    const result = await commitChatPatch(
      client,
      input.draftId,
      patch,
      row.version,
      now,
      'calculator',
    );
    await storeLineAssistantMessage(
      client,
      key,
      {
        text: result.ok ? APPLY_DONE : result.message,
        thinking: '',
        steps: [],
        drafts: [],
        notices: [],
        status: 'complete',
        ...(result.ok ? { patch } : {}),
        draftId: input.draftId,
      },
      now,
    );
    return result.ok ? { ok: true } : { ok: false, message: result.message };
  } catch (error) {
    console.error('applyCalculatorAction failed', error);
    return { ok: false, message: APPLY_FAILED };
  } finally {
    client.release();
  }
}
