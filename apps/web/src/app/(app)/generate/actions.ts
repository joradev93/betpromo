'use server';

import { revalidatePath } from 'next/cache';
import { currentUser } from '@/auth/current.ts';
import { isDemandOption, recordDemandSignal } from '@/data/demand-signals.ts';
import { shownCompliance } from '@/data/generated-compliance.ts';
import {
  createBatch,
  loadChat,
  loadGeneratedPromotion,
  recheckStaleForScreens,
} from '@/data/generation-store.ts';
import { withLatestRuleset } from '@/data/ruleset.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { GENERATE_FAILED, NO_PRODUCTS, NO_PROJECT, PRODUCTS_REQUIRED, SIGNED_OUT } from './copy.ts';
import type { Screen } from './[id]/turn.ts';

const dayOf = (now: Date): string => now.toISOString().slice(0, 10);

export type GenerateResult = { ok: true; batchId: string } | { ok: false; message: string };

/**
 * The one "Generate promotions" button (decision 31). A server action is a public endpoint: the
 * settings are checked again on the server (`createBatch` refuses verticals the operator does not
 * run). No model is called: the generator is deterministic.
 */
export async function generateAction(settings: unknown): Promise<GenerateResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  const client = await dbPool().connect();
  try {
    const workspace = await loadWorkspace(client);
    if (workspace === undefined) return { ok: false, message: NO_PROJECT };
    if (workspace.verticals.length === 0) return { ok: false, message: NO_PRODUCTS };
    const verticals = (settings as { verticals?: unknown } | null)?.verticals;
    if (!Array.isArray(verticals) || verticals.length === 0) {
      return { ok: false, message: PRODUCTS_REQUIRED };
    }
    const now = new Date();
    // Under the re-check lock, with the ruleset loaded inside it (ruleset.ts), so the stored
    // results never carry a ruleset older than one a rule save already applied.
    const batch = await withLatestRuleset(client, (ruleset) =>
      createBatch(client, settings, { ruleset, today: dayOf(now), now }),
    );
    revalidatePath('/generate');
    return { ok: true, batchId: batch.id };
  } catch (error) {
    console.error('generateAction failed', error);
    return { ok: false, message: GENERATE_FAILED };
  } finally {
    client.release();
  }
}

/**
 * One generated promotion as stored, read again after every chat turn ends (S10g spec §6): its
 * promotion, reasons, current compliance result and chat, read the way the page reads them. A
 * stopped or broken turn may have saved a change whose `change` event never arrived, so the screen
 * never keeps a compliance result older than the stored one (design brief §7a). Undefined when it
 * cannot be read.
 */
export async function loadScreenAction(promotionId: unknown): Promise<Screen | undefined> {
  if ((await currentUser()) === undefined) return undefined;
  if (typeof promotionId !== 'string' || promotionId.length > 20) return undefined;
  const client = await dbPool().connect();
  try {
    const ruleset = await recheckStaleForScreens(client, new Date());
    const view = await loadGeneratedPromotion(client, promotionId, { ruleset });
    if (view === undefined) return undefined;
    return {
      promotion: view.promotion,
      reasons: view.reasons,
      report: shownCompliance(view.compliance),
      messages: await loadChat(client, promotionId),
    };
  } catch (error) {
    console.error('loadScreenAction failed', error);
    return undefined;
  } finally {
    client.release();
  }
}

/**
 * A click on a disabled export option (decision 33): recorded as a demand signal and nothing
 * else. Anything but a known option id is ignored.
 */
export async function recordDemandAction(option: unknown): Promise<{ ok: boolean }> {
  if ((await currentUser()) === undefined) return { ok: false };
  if (!isDemandOption(option)) return { ok: false };
  const client = await dbPool().connect();
  try {
    await recordDemandSignal(client, option, new Date());
    return { ok: true };
  } catch (error) {
    console.error('recordDemandAction failed', error);
    return { ok: false };
  } finally {
    client.release();
  }
}
