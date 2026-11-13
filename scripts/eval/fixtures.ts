/**
 * Loads the frozen fixture corpus: fixtures/<domain>-<YYYY-MM-DD>[-n]/
 *   page.html      captured page
 *   meta.json      capture metadata (machine-written)
 *   expected.json  ground truth (human-written, read-only for agents — AGENTS.md rule 4)
 *
 * One bad fixture never stops the others: it becomes a problem naming the fixture and why.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ParsedPromotion } from '@betpromo/domain';
import { fieldSchema, parsePromotion, parsedPromotionInputSchema } from '@betpromo/domain';
import type { Meta } from '@betpromo/capture';
import { metaSchema } from '@betpromo/capture';
import { z } from 'zod';

export const FIXTURES_ROOT = fileURLToPath(new URL('../../fixtures', import.meta.url));

/** Directories under fixtures/ that are not fixtures. */
const NOT_FIXTURES = new Set(['probe']);

const FIXTURE_ID = /^[a-z0-9.-]+\.[a-z]{2,}-\d{4}-\d{2}-\d{2}(?:-\d+)?$/;

/** expected.json. human_count is the number of promotions a person counted on the page (D2). */
export const expectedFileSchema = z.strictObject({
  human_count: fieldSchema('count'),
  promotions: z.array(parsedPromotionInputSchema),
});

export interface Fixture {
  readonly id: string;
  readonly dir: string;
  readonly html: string;
  readonly meta: Meta;
  readonly expected: {
    readonly human_count: number;
    readonly promotions: readonly ParsedPromotion[];
  };
}

export interface FixtureProblem {
  readonly id: string;
  readonly reason: string;
}

export interface LoadedCorpus {
  readonly fixtures: Fixture[];
  readonly problems: FixtureProblem[];
}

class FixtureError extends Error {}

function readJson(dir: string, file: string): unknown {
  try {
    return JSON.parse(readFileSync(join(dir, file), 'utf8'));
  } catch (error) {
    throw new FixtureError(`${file} is not valid JSON: ${(error as Error).message}`);
  }
}

function readPage(dir: string): string {
  let html: string;
  try {
    html = readFileSync(join(dir, 'page.html'), 'utf8');
  } catch (error) {
    throw new FixtureError(`page.html cannot be read: ${(error as Error).message}`);
  }
  if (html.trim() === '') throw new FixtureError('page.html is blank');
  return html;
}

function validate<T>(schema: z.ZodType<T>, value: unknown, file: string): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new FixtureError(`${file} is invalid:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

function loadOne(id: string, dir: string): Fixture {
  if (!FIXTURE_ID.test(id)) {
    throw new FixtureError(
      'directory name must be <domain>-<YYYY-MM-DD>, optionally with -2, -3 for a later capture',
    );
  }

  const missing = ['page.html', 'meta.json', 'expected.json'].filter(
    (f) => !existsSync(join(dir, f)),
  );
  if (missing.length > 0) throw new FixtureError(`missing ${missing.join(', ')}`);

  const meta = validate(metaSchema, readJson(dir, 'meta.json'), 'meta.json');
  const expected = validate(expectedFileSchema, readJson(dir, 'expected.json'), 'expected.json');

  return {
    id,
    dir,
    html: readPage(dir),
    meta,
    expected: {
      human_count: expected.human_count,
      promotions: expected.promotions.map((p) => parsePromotion(p)),
    },
  };
}

export function loadFixtures(root: string = FIXTURES_ROOT): LoadedCorpus {
  const fixtures: Fixture[] = [];
  const problems: FixtureProblem[] = [];
  if (!existsSync(root)) return { fixtures, problems };

  const ids = readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !NOT_FIXTURES.has(e.name))
    .map((e) => e.name)
    .sort();

  for (const id of ids) {
    try {
      fixtures.push(loadOne(id, join(root, id)));
    } catch (error) {
      if (!(error instanceof FixtureError)) throw error;
      problems.push({ id, reason: error.message });
    }
  }

  return { fixtures, problems };
}
