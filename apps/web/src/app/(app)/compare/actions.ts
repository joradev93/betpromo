'use server';

import { revalidatePath } from 'next/cache';
import type { PoolClient } from 'pg';
import { currentUser } from '@/auth/current.ts';
import type { LineDraft } from '@/data/line-drafts.ts';
import {
  AlreadyDraftedError,
  NotAGapError,
  createGapDraft,
  toLineDraft,
} from '@/data/line-drafts.ts';
import { withLatestRuleset } from '@/data/ruleset.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { NO_PRODUCTS, NO_PROJECT, SIGNED_OUT } from '../generate/copy.ts';
import { ALREADY_DRAFTED, GENERATE_LINE_FAILED, NOT_A_GAP } from './copy.ts';

export type GenerateLineResult =
  | { readonly ok: true; readonly draft: LineDraft }
  | { readonly ok: false; readonly message: string };

/**
 * "Generate" on one gap row of /compare (backlog item 8): one draft for that line, with the
 * operator's saved stance, their generation limits and rules, stored and checked like any batch, so
 * it is also the line's newest draft ("Your draft", item 9). A server
 * action is a public endpoint: the line is validated again on the server (`parseTargetLine`; a
 * product the operator does not run is refused), and a line that is not a gap is refused with
 * nothing stored (`createGapDraft`). No model is called: the generator is deterministic.
 */
export async function generateLineAction(line: unknown): Promise<GenerateLineResult> {
  let client: PoolClient | undefined;
  try {
    if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
    client = await dbPool().connect();
    const db = client;
    const workspace = await loadWorkspace(db);
    if (workspace === undefined) return { ok: false, message: NO_PROJECT };
    if (workspace.verticals.length === 0) return { ok: false, message: NO_PRODUCTS };
    const now = new Date();
    // Under the re-check lock, with the ruleset loaded inside it (ruleset.ts), so the stored
    // result never carries a ruleset older than one a rule save already applied. A refused line
    // throws inside it, so its transaction rolls back.
    const view = await withLatestRuleset(db, (ruleset) =>
      createGapDraft(db, line, { ruleset, today: now.toISOString().slice(0, 10), now }),
    );
    revalidatePath('/compare');
    return { ok: true, draft: toLineDraft(view) };
  } catch (error) {
    if (error instanceof NotAGapError) return { ok: false, message: NOT_A_GAP };
    if (error instanceof AlreadyDraftedError) return { ok: false, message: ALREADY_DRAFTED };
    console.error('generateLineAction failed', error);
    return { ok: false, message: GENERATE_LINE_FAILED };
  } finally {
    client?.release();
  }
}
