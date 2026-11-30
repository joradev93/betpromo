'use server';

import { randomUUID } from 'node:crypto';
import { currentUser } from '@/auth/current.ts';
import { defaultCompetitorLimit } from '@/data/config.ts';
import { dbPool } from '@/lib/db.ts';
import type { CreateResult } from '@/onboarding/create.ts';
import { createProject } from '@/onboarding/create.ts';
import { knownDomains } from '@/onboarding/domain-status.ts';
import { createInputSchema } from '@/onboarding/input.ts';
import { promoteFiles, uploadsDir } from '@/uploads/store.ts';
// Relative path on purpose: the worker's package entry pulls in Playwright and the parser.
import { saveTarget } from '../../../../../worker/src/targets.ts';

const SIGNED_OUT = 'You are signed out. Sign in again.';
const INVALID = 'Some answers are missing or not valid. Check each step and try again.';
const FAILED = 'The project could not be created. Try again.';

/** The most domains one status read looks up. */
const MAX_DOMAINS = 20;

/**
 * Creates the project from the onboarding draft. The wizard shows the created screen and then goes
 * to `/scan`. A server action is a public endpoint, so the draft is validated again here with the
 * same rules as the wizard.
 */
export async function createProjectAction(
  draft: unknown,
): Promise<Extract<CreateResult, { ok: false }> | { ok: true }> {
  if ((await currentUser()) === undefined) return { ok: false, message: SIGNED_OUT };
  const limit = defaultCompetitorLimit();
  const parsed = createInputSchema(limit).safeParse(draft);
  if (!parsed.success) return { ok: false, message: INVALID };

  let result: CreateResult;
  const client = await dbPool().connect();
  try {
    result = await createProject(
      client,
      { ...parsed.data, competitorLimit: limit },
      {
        uploadsDir: uploadsDir(),
        saveTarget,
        promoteFiles,
        newId: randomUUID,
        now: () => new Date(),
      },
    );
  } catch (error) {
    console.error('createProjectAction failed', error);
    result = { ok: false, message: FAILED };
  } finally {
    client.release();
  }
  return result.ok ? { ok: true } : result;
}

/** The domains among `domains` that are already learned ("ready to scan"). Read only. */
export async function domainStatusAction(domains: string[]): Promise<string[]> {
  if ((await currentUser()) === undefined) throw new Error(SIGNED_OUT);
  if (!Array.isArray(domains)) throw new Error('domains must be a list');
  const wanted = domains
    .filter((d): d is string => typeof d === 'string' && d !== '')
    .slice(0, MAX_DOMAINS);
  const client = await dbPool().connect();
  try {
    return [...(await knownDomains(client, wanted))];
  } finally {
    client.release();
  }
}
