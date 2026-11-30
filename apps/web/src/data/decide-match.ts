/**
 * The operator's answer to a provisional match (design brief §7a, decision 40): the one write the
 * screens do. The answer goes to the competitor's identity state (`confirmMatch` / `rejectMatch`)
 * and to the stored change, in one transaction, so the two never disagree.
 */
import type { CompetitorState } from '@betpromo/identity';
import {
  confirmMatch,
  inTransaction,
  loadState,
  rejectMatch,
  writeState,
} from '@betpromo/identity';
import type { ClientBase } from 'pg';

export type MatchDecision = 'confirmed' | 'rejected';

interface ChangeRow {
  competitor_id: string;
  promotion_id: string;
  provisional: { signature: string; score: number } | null;
  decision: MatchDecision | null;
}

/**
 * Applies the decision to the change `changeId`. One provisional match can be stored as several
 * changes (one per changed field); they are one question, so every undecided change of the same
 * competitor, promotion and signature gets the same decision. Throws for an unknown change.
 */
export async function decideMatch(
  client: ClientBase,
  changeId: number,
  decision: MatchDecision,
): Promise<'decided' | 'already_decided' | 'not_provisional'> {
  return inTransaction(client, async () => {
    // FOR UPDATE: two clicks at once decide once; the second waits and reads the decision.
    const { rows } = await client.query<ChangeRow>(
      `SELECT competitor_id, promotion_id, provisional, decision FROM promotion_changes
        WHERE id = $1 FOR UPDATE`,
      [changeId],
    );
    const change = rows[0];
    if (change === undefined) throw new Error(`change ${String(changeId)} not found`);
    if (change.provisional === null) return 'not_provisional';
    if (change.decision !== null) return 'already_decided';

    const { signature } = change.provisional;
    const state = await loadState(client, change.competitor_id);
    const apply: (s: CompetitorState, id: string, sig: string) => CompetitorState =
      decision === 'confirmed' ? confirmMatch : rejectMatch;
    await writeState(client, apply(state, change.promotion_id, signature));
    await client.query(
      `UPDATE promotion_changes SET decision = $1
        WHERE competitor_id = $2 AND promotion_id = $3 AND decision IS NULL
          AND provisional ->> 'signature' = $4`,
      [decision, change.competitor_id, change.promotion_id, signature],
    );
    return 'decided';
  });
}
