/**
 * Runs the real parser over fixtures and records the results (S03 design 4.7). Page fixtures go
 * through content reduction and extraction; endpoint fixtures through the domain map and
 * component classification. With `batch`, all fixtures start together so a batching client
 * sends their first requests as one Message Batch.
 */
import type { ComponentType } from '@betpromo/domain';
import type { ModelId } from '@betpromo/domain';
import { PARSER_MODEL, PRODUCTS, activeTypes, costUsd } from '@betpromo/domain';
import type { Effort, ModelClient, ModelReply, ParseReport } from '@betpromo/parser';
import {
  classifyEndpoint,
  extractPromotions,
  instructionsHash,
  mapEndpoint,
  pageTitle,
  parserTypes,
  reduceHtml,
} from '@betpromo/parser';
import type { Fixture } from './fixtures.ts';
import type { Recording, RecordingSet, RunKind } from './recording.ts';
import { inputHashOf, writeRecording } from './recording.ts';
import { PROFILES } from './subset.ts';

export function typesFor(runKind: RunKind): ReadonlySet<ComponentType> {
  if (runKind === 'full') return parserTypes(activeTypes([...PRODUCTS]));
  return parserTypes(activeTypes(PROFILES[runKind].products));
}

/** The page input the parser sees. */
export function inputOf(f: Fixture): string {
  return f.source === 'page' ? reduceHtml(f.html) : JSON.stringify(f.json);
}

/** Identifies everything the model reads from the fixture: the input and, for pages, the title. */
export function inputHashFor(f: Fixture): string {
  return inputHashOf(f.source === 'page' ? `${pageTitle(f.html)}\n${inputOf(f)}` : inputOf(f));
}

export interface RunOptions {
  readonly client: ModelClient;
  readonly root: string;
  readonly set: RecordingSet;
  readonly runKind: RunKind;
  readonly effort: Effort;
  readonly batch: boolean;
  /** The model the client calls; PARSER_MODEL when not set. Prices and records the run. */
  readonly model?: ModelId;
  readonly onFixture?: (id: string, rec: Recording) => void;
}

function recorder(client: ModelClient, replies: unknown[]): ModelClient {
  return {
    async complete(req) {
      const reply: ModelReply = await client.complete(req);
      replies.push(
        reply.ok ? { stopReason: reply.stopReason, text: reply.text } : { error: reply.error },
      );
      return reply;
    },
  };
}

async function runOne(f: Fixture, opts: RunOptions): Promise<Recording> {
  const types = typesFor(opts.runKind);
  const replies: unknown[] = [];
  const client = recorder(opts.client, replies);
  const capturedAt = f.meta.captured_at.slice(0, 10);
  const input = inputOf(f);

  let result: { promotions: unknown[]; report: ParseReport };
  if (f.source === 'page') {
    result = await extractPromotions(
      { text: input, url: f.meta.url, capturedAt, title: pageTitle(f.html) },
      { client, types },
    );
  } else {
    result = await classifyEndpoint(mapEndpoint(f.domain, f.json), {
      client,
      types,
      url: f.meta.url,
      capturedAt,
    });
  }

  const cost = result.report.usage.reduce(
    (sum, u) => sum + costUsd(opts.model ?? PARSER_MODEL, u, opts.batch),
    0,
  );
  const rec: Recording = {
    fixtureId: f.id,
    set: opts.set,
    runKind: opts.runKind,
    model: opts.model ?? PARSER_MODEL,
    effort: opts.effort,
    instructionsHash: instructionsHash(types),
    inputHash: inputHashFor(f),
    createdAt: new Date().toISOString(),
    batch: opts.batch,
    promotions: result.promotions,
    report: result.report,
    replies,
    costUsd: cost,
  };
  writeRecording(opts.root, rec);
  opts.onFixture?.(f.id, rec);
  return rec;
}

export async function runFixtures(
  fixtures: readonly Fixture[],
  opts: RunOptions,
): Promise<{ recordings: Recording[]; totalCostUsd: number }> {
  let recordings: Recording[];
  if (opts.batch) {
    recordings = await Promise.all(fixtures.map((f) => runOne(f, opts)));
  } else {
    recordings = [];
    for (const f of fixtures) recordings.push(await runOne(f, opts));
  }
  return { recordings, totalCostUsd: recordings.reduce((s, r) => s + r.costUsd, 0) };
}
