'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/auth/current.ts';
import type { FormErrors } from '@/own-rules/kinds.ts';
import {
  addCompetitor,
  removeCompetitor,
  removeOwnRule,
  saveOwnRule,
  saveProducts,
} from '@/data/settings.ts';
import { saveStance } from '@/data/generation-store.ts';
import { dbPool } from '@/lib/db.ts';
// Relative path on purpose: the worker's package entry pulls in Playwright and the parser.
import { saveTarget } from '../../../../../worker/src/targets.ts';
import {
  ADD_FAILED,
  DUPLICATE_COMPETITOR,
  LIMIT_REACHED,
  NO_PROJECT,
  OWN_WEBSITE,
  PRODUCTS_FAILED,
  PRODUCTS_REQUIRED,
  REMOVE_FAILED,
  REMOVE_WHILE_SCANNING,
  RULE_DELETE_FAILED,
  RULE_GONE,
  RULE_NOT_RECHECKED,
  RULE_SAVE_FAILED,
  SIGNED_OUT,
  STANCE_FAILED,
} from './copy.ts';

export type ActionResult = { ok: true } | { ok: false; message: string };

/** The longest address accepted; longer input is refused before it is parsed. */
const MAX_URL = 2000;

/**
 * Adds a competitor after onboarding (S10c settings, and the button on /competitors). A server
 * action is a public endpoint: the input is checked again on the server.
 */
export async function addCompetitorAction(url: unknown): Promise<ActionResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  if (typeof url !== 'string' || url.length > MAX_URL) return { ok: false, message: ADD_FAILED };
  const client = await dbPool().connect();
  try {
    const result = await addCompetitor(client, url, { saveTarget, newId: randomUUID });
    if (result.ok) {
      revalidatePath('/', 'layout');
      return { ok: true };
    }
    switch (result.reason) {
      case 'invalid':
        return { ok: false, message: result.message };
      case 'duplicate':
        return { ok: false, message: DUPLICATE_COMPETITOR };
      case 'own_website':
        return { ok: false, message: OWN_WEBSITE };
      case 'limit':
        return { ok: false, message: LIMIT_REACHED };
      case 'no_workspace':
        return { ok: false, message: NO_PROJECT };
    }
  } catch (error) {
    console.error('addCompetitorAction failed', error);
    return { ok: false, message: ADD_FAILED };
  } finally {
    client.release();
  }
}

/** Saves the product mix (spec stage 02). An added product raises the re-scan banner. */
export async function saveProductsAction(products: unknown): Promise<ActionResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  if (!Array.isArray(products)) return { ok: false, message: PRODUCTS_FAILED };
  const client = await dbPool().connect();
  try {
    const result = await saveProducts(client, products, new Date());
    if (result.ok) {
      revalidatePath('/', 'layout');
      return { ok: true };
    }
    if (result.reason === 'no_workspace') return { ok: false, message: NO_PROJECT };
    return { ok: false, message: products.length === 0 ? PRODUCTS_REQUIRED : PRODUCTS_FAILED };
  } catch (error) {
    console.error('saveProductsAction failed', error);
    return { ok: false, message: PRODUCTS_FAILED };
  } finally {
    client.release();
  }
}

/** Saves the counter-offer stance (S10h; it moved here from the generate form). */
export async function saveStanceAction(stance: unknown): Promise<ActionResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  if (stance !== 'conservative' && stance !== 'aggressive') {
    return { ok: false, message: STANCE_FAILED };
  }
  const client = await dbPool().connect();
  try {
    await saveStance(client, stance);
    revalidatePath('/settings');
    return { ok: true };
  } catch (error) {
    console.error('saveStanceAction failed', error);
    return { ok: false, message: STANCE_FAILED };
  } finally {
    client.release();
  }
}

export type RuleActionResult =
  { ok: true; notice?: string } | { ok: false; message: string; errors?: FormErrors };

const MAX_ID = 40;

/**
 * Adds an own compliance rule (`id` undefined) or changes one, then re-checks every own promotion
 * (design 2026-12-01, "Own rules"). The form is checked again on the server.
 */
export async function saveOwnRuleAction(id: unknown, form: unknown): Promise<RuleActionResult> {
  const user = await currentUser();
  if (user === undefined) return { ok: false, message: SIGNED_OUT };
  if (id !== undefined && (typeof id !== 'string' || id.length > MAX_ID)) {
    return { ok: false, message: RULE_SAVE_FAILED };
  }
  const client = await dbPool().connect();
  try {
    const result = await saveOwnRule(
      client,
      { ...(id === undefined ? {} : { id }), form },
      { userId: user.userId, now: new Date() },
    );
    if (result.ok) {
      revalidatePath('/', 'layout');
      return result.rechecked ? { ok: true } : { ok: true, notice: RULE_NOT_RECHECKED };
    }
    switch (result.reason) {
      case 'invalid':
        return { ok: false, message: RULE_SAVE_FAILED, errors: result.errors };
      case 'not_found':
        return { ok: false, message: RULE_GONE };
      case 'no_account':
        return { ok: false, message: SIGNED_OUT };
      case 'no_workspace':
        return { ok: false, message: NO_PROJECT };
    }
  } catch (error) {
    console.error('saveOwnRuleAction failed', error);
    return { ok: false, message: RULE_SAVE_FAILED };
  } finally {
    client.release();
  }
}

/** Deletes an own rule, then re-checks every own promotion without it. */
export async function deleteOwnRuleAction(id: unknown): Promise<RuleActionResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  if (typeof id !== 'string' || id.length > MAX_ID) {
    return { ok: false, message: RULE_DELETE_FAILED };
  }
  const client = await dbPool().connect();
  try {
    const result = await removeOwnRule(client, id, new Date());
    if (!result.ok) return { ok: false, message: RULE_GONE };
    revalidatePath('/', 'layout');
    return result.rechecked ? { ok: true } : { ok: true, notice: RULE_NOT_RECHECKED };
  } catch (error) {
    console.error('deleteOwnRuleAction failed', error);
    return { ok: false, message: RULE_DELETE_FAILED };
  } finally {
    client.release();
  }
}

/** Removes a competitor for good (decisions 22 and 25), after the confirmation dialog. */
export async function removeCompetitorAction(competitorId: unknown): Promise<ActionResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  if (typeof competitorId !== 'string' || competitorId.length > 200) {
    return { ok: false, message: REMOVE_FAILED };
  }
  const client = await dbPool().connect();
  try {
    const result = await removeCompetitor(client, competitorId);
    if (result.ok) {
      revalidatePath('/', 'layout');
      return { ok: true };
    }
    return {
      ok: false,
      message: result.reason === 'scan_running' ? REMOVE_WHILE_SCANNING : REMOVE_FAILED,
    };
  } catch (error) {
    console.error('removeCompetitorAction failed', error);
    return { ok: false, message: REMOVE_FAILED };
  } finally {
    client.release();
  }
}
