'use server';

import { revalidatePath } from 'next/cache';
import type { MatchDecision } from '@/data/decide-match.ts';
import { decideMatch } from '@/data/decide-match.ts';
import { dbPool } from '@/lib/db.ts';

/**
 * Confirm or reject a provisional match from the activity panel (design brief §7a, decision 40).
 * A server action is a public endpoint, so its arguments are checked before they reach the
 * database.
 */
export async function decideMatchAction(changeId: number, decision: MatchDecision): Promise<void> {
  if (!Number.isSafeInteger(changeId) || changeId < 1) {
    throw new Error(`not a change id: ${String(changeId)}`);
  }
  if (decision !== 'confirmed' && decision !== 'rejected') {
    throw new Error(`not a decision: ${String(decision)}`);
  }
  const client = await dbPool().connect();
  try {
    await decideMatch(client, changeId, decision);
  } finally {
    client.release();
  }
  revalidatePath('/dashboard');
}
