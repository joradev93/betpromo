'use server';

import { revalidatePath } from 'next/cache';
import { currentUser } from '@/auth/current.ts';
import { saveGenerationLimits } from '@/data/generation-limits.ts';
import { dbPool } from '@/lib/db.ts';
import { LIMITS_FAILED, LIMITS_INVALID, LIMITS_SIGNED_OUT } from './limits-copy.ts';
import type { LimitsErrors, LimitsForm } from './limits-form.ts';
import { LIMITS_FORM_KEYS, formOfLimits, keepCurrency, limitsOfForm } from './limits-form.ts';

export type LimitsResult =
  { ok: true; saved: LimitsForm } | { ok: false; message: string; errors?: LimitsErrors };

/** The longest text one box accepts; anything longer is refused before it is read. */
const MAX_BOX = 32;

function asForm(raw: unknown): LimitsForm | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const form: Record<string, string> = {};
  for (const key of LIMITS_FORM_KEYS) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value !== 'string' || value.length > MAX_BOX) return undefined;
    form[key] = value;
  }
  return form as unknown as LimitsForm;
}

/**
 * Saves the generation limits (backlog design 2026-12-01, item 2). A server action is a public
 * endpoint: the boxes are read again here, and the store checks the limits with the generator's
 * own schema. Limits change future drafts only; nothing is re-checked, because they never flag.
 */
export async function saveGenerationLimitsAction(raw: unknown): Promise<LimitsResult> {
  if ((await currentUser()) === undefined) return { ok: false, message: LIMITS_SIGNED_OUT };
  const form = asForm(raw);
  if (form === undefined) return { ok: false, message: LIMITS_FAILED };
  const parsed = limitsOfForm(form);
  if (!parsed.ok) return { ok: false, message: LIMITS_INVALID, errors: parsed.errors };
  const client = await dbPool().connect();
  try {
    const saved = await saveGenerationLimits(client, parsed.limits, new Date());
    revalidatePath('/settings');
    return { ok: true, saved: formOfLimits(saved, keepCurrency(form.currency) || undefined) };
  } catch (error) {
    console.error('saveGenerationLimitsAction failed', error);
    return { ok: false, message: LIMITS_FAILED };
  } finally {
    client.release();
  }
}
