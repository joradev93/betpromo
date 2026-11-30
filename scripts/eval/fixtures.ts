/**
 * Loads the frozen fixture corpus: fixtures/<domain>-<YYYY-MM-DD>[-n]/
 *   page.html      captured page                       (page fixtures)
 *   response.json  recorded endpoint response body     (endpoint fixtures, S03 design D4)
 *   meta.json      capture metadata (machine-written)
 *   expected.json  ground truth (human-written, read-only for agents — AGENTS.md rule 4)
 *
 * One bad fixture never stops the others: it becomes a problem naming the fixture and why.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ParsedPromotion } from '@betpromo/domain';
import type { ListedPromotion } from '@betpromo/domain';
import {
  fieldSchema,
  listedPromotionSchema,
  parsedPromotionInputSchema,
  parsePromotion,
} from '@betpromo/domain';
import type { Meta } from '@betpromo/capture';
import { metaSchema } from '@betpromo/capture';
import { z } from 'zod';

export const FIXTURES_ROOT = fileURLToPath(new URL('../../fixtures', import.meta.url));

/**
 * Directories under fixtures/ that are not fixtures (alerts/: the S05 rendered emails; recon/: the
 * S07 G4 records; documents/: the S11 document fixtures, loaded by scripts/documents/fixtures.ts).
 */
const NOT_FIXTURES = new Set(['probe', 'parser-runs', 'alerts', 'recon', 'documents']);

const FIXTURE_ID = /^[a-z0-9.-]+\.[a-z]{2,}-\d{4}-\d{2}-\d{2}(?:-\d+)?$/;

/**
 * expected.json. human_count is the number of promotions a person counted on the page (D2).
 * `page` says what the page is (list-pages design, 2026-11-15): an item page (one promotion's own
 * page) holds full parsed promotions; a list page or list endpoint only finds promotions, so it
 * holds names only — a card never feeds promotion logic.
 */
export const expectedFileSchema = z.discriminatedUnion('page', [
  z.strictObject({
    human_count: fieldSchema('count'),
    page: z.literal('item'),
    promotions: z.array(parsedPromotionInputSchema),
  }),
  z.strictObject({
    human_count: fieldSchema('count'),
    page: z.literal('list'),
    promotions: z.array(listedPromotionSchema),
  }),
]);

/** meta.json of an endpoint fixture: the request that produced response.json. */
export const endpointMetaSchema = z.strictObject({
  source: z.literal('endpoint'),
  url: fieldSchema('url'),
  method: z.enum(['GET', 'POST']),
  body: z.string().exactOptional(),
  captured_at: z.iso.datetime(),
});
export type EndpointMeta = z.infer<typeof endpointMetaSchema>;

/** The ground truth of one fixture: full promotions for an item page, names for a list. */
export type Expected =
  | {
      readonly human_count: number;
      readonly page: 'item';
      readonly promotions: readonly ParsedPromotion[];
    }
  | {
      readonly human_count: number;
      readonly page: 'list';
      readonly promotions: readonly ListedPromotion[];
    };

interface FixtureBase {
  readonly id: string;
  readonly dir: string;
  readonly expected: Expected;
}

export interface PageFixture extends FixtureBase {
  readonly source: 'page';
  readonly html: string;
  readonly meta: Meta;
}

export interface EndpointFixture extends FixtureBase {
  readonly source: 'endpoint';
  /** The site the endpoint belongs to: the fixture id without its date. */
  readonly domain: string;
  readonly json: unknown;
  readonly meta: EndpointMeta;
}

export type Fixture = PageFixture | EndpointFixture;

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

  const endpoint = existsSync(join(dir, 'response.json'));
  const missing = ['meta.json', 'expected.json'].filter((f) => !existsSync(join(dir, f)));
  if (!endpoint && !existsSync(join(dir, 'page.html'))) {
    missing.unshift('page.html or response.json');
  }
  if (missing.length > 0) throw new FixtureError(`missing ${missing.join(', ')}`);

  const parsed = validate(expectedFileSchema, readJson(dir, 'expected.json'), 'expected.json');
  const expected: Expected =
    parsed.page === 'item'
      ? { ...parsed, promotions: parsed.promotions.map((p) => parsePromotion(p)) }
      : parsed;

  if (endpoint) {
    return {
      source: 'endpoint',
      id,
      dir,
      domain: id.replace(/-\d{4}-\d{2}-\d{2}(?:-\d+)?$/, ''),
      json: readJson(dir, 'response.json'),
      meta: validate(endpointMetaSchema, readJson(dir, 'meta.json'), 'meta.json'),
      expected,
    };
  }
  return {
    source: 'page',
    id,
    dir,
    html: readPage(dir),
    meta: validate(metaSchema, readJson(dir, 'meta.json'), 'meta.json'),
    expected,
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
