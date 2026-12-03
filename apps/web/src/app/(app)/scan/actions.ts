'use server';

import { currentUser } from '@/auth/current.ts';
import type { LearnOutcome, StartRefusal } from '@/data/manual-scan.ts';
import {
  requestStop,
  startRetryRun,
  startRun,
  storeLearningOutcome,
  storeLearningProgress,
} from '@/data/manual-scan.ts';
import { dbPool } from '@/lib/db.ts';
import { failureText } from './copy.ts';

const SIGNED_OUT = 'You are signed out. Sign in again.';
/** Longer than any reason the extension or the bridge reports. */
const MAX_REASON = 500;
/** The most log lines one learning report carries, and the longest line (spec §6.2). */
const MAX_LINES = 200;
const MAX_LINE = 500;

function runIdOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error('not a run id');
  }
  return value;
}

function itemKeyOf(value: unknown): string {
  if (typeof value !== 'string' || value === '' || value.length > 200) {
    throw new Error('not an item key');
  }
  return value;
}

function tabIdOf(value: unknown): string {
  if (typeof value !== 'string' || value === '' || value.length > 100) {
    throw new Error('not a tab id');
  }
  return value;
}

function linesOf(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > MAX_LINES ||
    !value.every((line) => typeof line === 'string' && line.length <= MAX_LINE)
  ) {
    throw new Error('not log lines');
  }
  return value as string[];
}

/**
 * Checks the outcome a tab reports. A failure's reason is turned into plain words here, so only
 * text from `copy.ts` is ever stored.
 */
function outcomeOf(value: unknown): LearnOutcome {
  if (typeof value === 'object' && value !== null) {
    const { kind, reason } = value as { kind?: unknown; reason?: unknown };
    if (kind === 'learned') return { kind };
    if (kind === 'failed' && typeof reason === 'string' && reason.length <= MAX_REASON) {
      return { kind, reason: failureText(reason) };
    }
    if (kind === 'skipped' && reason === 'needs_extension') return { kind, reason };
  }
  throw new Error('not a learning outcome');
}

/** Starts a manual scan (spec §6.1), or says why not (§6.5). */
export async function startScanAction(): Promise<{ id: number } | { refused: StartRefusal }> {
  if ((await currentUser()) === undefined) throw new Error(SIGNED_OUT);
  const client = await dbPool().connect();
  try {
    return await startRun(client, new Date());
  } finally {
    client.release();
  }
}

/**
 * Reads one page of a full run again (a "Not read" line's button, owner request 2026-12-03), or
 * says why not (§6.5).
 */
export async function readAgainAction(
  runId: number,
  itemKey: string,
  index: number,
): Promise<{ id: number } | { refused: StartRefusal }> {
  if ((await currentUser()) === undefined) throw new Error(SIGNED_OUT);
  const run = runIdOf(runId);
  const key = itemKeyOf(itemKey);
  if (key !== 'own-website' && !key.startsWith('competitor:')) throw new Error('not a website');
  if (typeof index !== 'number' || !Number.isSafeInteger(index) || index <= 0) {
    throw new Error('not a page number');
  }
  const client = await dbPool().connect();
  try {
    return await startRetryRun(client, new Date(), {
      run,
      itemKey: key as 'own-website' | `competitor:${string}`,
      index,
    });
  } finally {
    client.release();
  }
}

/**
 * Stop (spec §6.1): a learning or queued run ends at once; a running one is asked to stop and the
 * worker ends it after the page in hand. A finished run is left alone.
 */
export async function stopScanAction(runId: number): Promise<void> {
  if ((await currentUser()) === undefined) throw new Error(SIGNED_OUT);
  const id = runIdOf(runId);
  const client = await dbPool().connect();
  try {
    await requestStop(client, id);
  } finally {
    client.release();
  }
}

/**
 * The learning log of one site so far, from the tab that drives the extension (spec §6.2): the
 * extension's whole log, of which only the new lines are stored. `driver: false` tells another tab
 * to show the log without starting the extension.
 */
export async function reportLearningProgress(
  runId: number,
  itemKey: string,
  tabId: string,
  lines: string[],
): Promise<{ driver: boolean }> {
  if ((await currentUser()) === undefined) throw new Error(SIGNED_OUT);
  const args = [runIdOf(runId), itemKeyOf(itemKey), tabIdOf(tabId), linesOf(lines)] as const;
  const client = await dbPool().connect();
  try {
    return await storeLearningProgress(client, ...args, new Date());
  } finally {
    client.release();
  }
}

/**
 * The end of one site's learning (spec §6.2): learned, failed with the extension's reason, or
 * skipped because the extension is missing. The failure is stored as S10d stores it, and the run
 * moves on to reading once every site to learn has an outcome. A tab that does not drive learning
 * writes nothing.
 */
export async function reportLearningOutcome(
  runId: number,
  itemKey: string,
  tabId: string,
  outcome: LearnOutcome,
): Promise<void> {
  if ((await currentUser()) === undefined) throw new Error(SIGNED_OUT);
  const args = [runIdOf(runId), itemKeyOf(itemKey), tabIdOf(tabId), outcomeOf(outcome)] as const;
  const client = await dbPool().connect();
  try {
    await storeLearningOutcome(client, ...args, new Date());
  } finally {
    client.release();
  }
}
