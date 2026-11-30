'use server';

import { currentUser } from '@/auth/current.ts';
import { clearStoredFailure, storeLearningFailure } from '@/data/capture.ts';
import { dbPool } from '@/lib/db.ts';
import { failureText } from './copy.ts';

const SIGNED_OUT = 'You are signed out. Sign in again.';
/** Longer than any reason the extension or the bridge reports. */
const MAX_REASON = 500;

function competitorIdOf(value: unknown): string {
  if (typeof value !== 'string' || value === '' || value.length > 200) {
    throw new Error('not a competitor id');
  }
  return value;
}

/**
 * Stores a failed learning run (spec §5.3, §6.1): the reason in plain words and the attempt time,
 * so a reload or another tab shows it and the site is not retried by itself. `reason` is what the
 * extension or the bridge reported; it is turned into plain words here, so only text from
 * `copy.ts` is ever stored. A server action is a public endpoint: arguments are checked, and only
 * an existing `competitor_learning` row is written.
 */
export async function recordLearningFailure(competitorId: string, reason: string): Promise<void> {
  if ((await currentUser()) === undefined) throw new Error(SIGNED_OUT);
  const id = competitorIdOf(competitorId);
  if (typeof reason !== 'string' || reason.length > MAX_REASON) throw new Error('not a reason');
  const client = await dbPool().connect();
  try {
    if (!(await storeLearningFailure(client, id, failureText(reason), new Date()))) {
      throw new Error(`no learning row for ${id}`);
    }
  } finally {
    client.release();
  }
}

/** Clears the stored failure after a successful run or on "Try again". */
export async function clearLearningFailure(competitorId: string): Promise<void> {
  if ((await currentUser()) === undefined) throw new Error(SIGNED_OUT);
  const id = competitorIdOf(competitorId);
  const client = await dbPool().connect();
  try {
    if (!(await clearStoredFailure(client, id))) throw new Error(`no learning row for ${id}`);
  } finally {
    client.release();
  }
}
