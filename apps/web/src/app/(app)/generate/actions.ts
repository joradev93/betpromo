'use server';

import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { Patch, Reason } from '@betpromo/generation';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/auth/current.ts';
import { isDemandOption, recordDemandSignal } from '@/data/demand-signals.ts';
import { shownCompliance } from '@/data/generated-compliance.ts';
import type { ChatMessage } from '@/data/generation-store.ts';
import { MAX_MESSAGE_LENGTH, createBatch, sendChatMessage } from '@/data/generation-store.ts';
import { withLatestRuleset } from '@/data/ruleset.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import {
  CHAT_FAILED,
  GENERATE_FAILED,
  MESSAGE_TOO_LONG,
  NO_PRODUCTS,
  NO_PROJECT,
  PRODUCTS_REQUIRED,
  SIGNED_OUT,
} from './copy.ts';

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

export type ChatResult =
  | {
      ok: true;
      reply: string;
      /** Present only when the message changed the promotion. */
      patch?: Patch;
      /** The promotion as stored after the turn: read back, never built from the reply. */
      promotion: ParsedPromotion;
      reasons: readonly Reason[];
      /** Undefined when there is no current result (not checked yet). */
      report: ComplianceReport | undefined;
      messages: readonly ChatMessage[];
    }
  | { ok: false; message: string };

/**
 * One chat turn on one generated promotion (decision 32). The reply is stored as a chat message
 * only; the promotion changes only through the structured patch the store applies, and what comes
 * back is the stored promotion with its compliance result, so the screen shows what was saved.
 */
export async function sendChatAction(promotionId: unknown, message: unknown): Promise<ChatResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  if (typeof promotionId !== 'string' || promotionId.length > 20 || typeof message !== 'string') {
    return { ok: false, message: CHAT_FAILED };
  }
  if (message.trim().length > MAX_MESSAGE_LENGTH) return { ok: false, message: MESSAGE_TOO_LONG };
  if (message.trim() === '') return { ok: false, message: CHAT_FAILED };
  const client = await dbPool().connect();
  try {
    const workspace = await loadWorkspace(client);
    if (workspace === undefined) return { ok: false, message: NO_PROJECT };
    const now = new Date();
    const today = dayOf(now);
    // Under the re-check lock, like every writer of compliance results (ruleset.ts).
    const turn = await withLatestRuleset(client, (ruleset) =>
      sendChatMessage(client, promotionId, message, { ruleset, today, now }),
    );
    const report = shownCompliance(turn.promotion.compliance);
    revalidatePath('/generate');
    return {
      ok: true,
      reply: turn.reply,
      ...(turn.patch === undefined ? {} : { patch: turn.patch }),
      promotion: turn.promotion.promotion,
      reasons: turn.promotion.reasons,
      report,
      messages: turn.messages,
    };
  } catch (error) {
    console.error('sendChatAction failed', error);
    return { ok: false, message: CHAT_FAILED };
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
