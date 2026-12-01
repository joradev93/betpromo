'use server';

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { currentUser } from '@/auth/current.ts';
import { addCompetitor, saveProducts } from '@/data/settings.ts';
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
  SIGNED_OUT,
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
