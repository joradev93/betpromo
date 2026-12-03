/**
 * Extraction (S03, approach A): one model call per page, validated by the gate, with one repair
 * request when something fails, and chunking when the page is long or the answer was cut off.
 * Model behaviour never throws: a refusal or an API error marks the page as failed.
 *
 * Two modes (list-pages design, 2026-11-15): item mode reads one promotion's own page into a
 * ParsedPromotion (logic answers, values, raw_text); list mode only finds the promotions a list
 * page lists, by name. A list page never feeds logic.
 */
import type { ListedPromotion, ParsedPromotion, Vertical } from '@betpromo/domain';
import { halve, mergePromotions, splitAtHeadings } from './chunk.ts';
import { type ConsensusFields, consensus } from './consensus.ts';
import type { GateResultOf } from './gate.ts';
import { gate, salvage } from './gate.ts';
import { numberLines } from './lines.ts';
import { buildInstructions } from './instructions.ts';
import { buildListInstructions, listGate, listOutputJsonSchema } from './list-mode.ts';
import type { ModelClient, ModelReply, Usage } from './model-client.ts';
import { outputJsonSchema } from './output-schema.ts';

export interface PageInput {
  /** The reduced page text (reduceHtml). */
  readonly text: string;
  readonly url: string;
  /** YYYY-MM-DD, for the missing-year rule. */
  readonly capturedAt: string;
  /** The page's <title>, which often carries the promotion's own name. */
  readonly title?: string;
}

export interface ParseReport {
  chunks: number;
  repairs: number;
  dropped: { name: string; reasons: readonly string[] }[];
  /** Values removed after a failed repair to keep the rest of a promotion (gate.salvage). */
  salvaged: string[];
  /**
   * Never-written fields the gate removed from accepted promotions, as "<name>/<path>", in page
   * order (owner decision 2026-11-16). Reported, not gated (docs/05-execution-plan.md).
   */
  notWritten: string[];
  /**
   * Promotions the gate left out because none of their components is in an active vertical
   * (rule 8), summed over chunks; in two-pass mode the first pass's count, as notWritten.
   */
  outOfScope: number;
  failed?: string;
  /**
   * Two-pass consensus (item mode): what the first pass gave and the second did not, removed, as
   * consensus.ts names it. Absent when the page was parsed once.
   */
  consensusDropped?: string[];
  /**
   * Two-pass consensus: the promotions both passes saw but read as different offers (consensus.ts
   * `unsure`), kept as the first pass read them. Absent when the page was parsed once.
   */
  unsure?: string[];
  usage: Usage[];
}

export interface ExtractDeps {
  readonly client: ModelClient;
  readonly verticals: ReadonlySet<Vertical>;
  /** Pages longer than this are split before the first call. */
  readonly maxChars?: number;
  /** Independent passes over the page (item mode); 2 keeps only what both state. Default 1. */
  readonly passes?: 1 | 2;
  /** With two passes: which fields a kept component takes (consensus.ts). Default CONSENSUS_FIELDS. */
  readonly consensusFields?: ConsensusFields;
}

/**
 * Passes the product and the S03 evaluation use (owner decision 2026-11-27): two, and only what
 * both state is kept (consensus.ts). One place, so the live parser and the eval cannot differ.
 */
export const ITEM_PASSES = 2;

/**
 * With two passes, the fields a kept promotion or component takes: 'both' keeps a field only when
 * both passes give it; 'first' keeps every field of the first pass and leaves to consensus only
 * which promotions and components exist. 'first' chosen by the owner on 2026-12-03 for the third S03b
 * live run (it scored about 2 points higher on field accuracy in offline replays of live runs 1 and 2).
 */
export const CONSENSUS_FIELDS: ConsensusFields = 'first';

export const MAX_OUTPUT_TOKENS = 64_000;
/**
 * Pages longer than this are split before the first call. The model reads far more than this; the
 * real limit is the answer length, handled by halving on max_tokens. Splitting a one-promotion page
 * would make each part name the promotion on its own (seen live on Big League, 57 KB).
 */
const DEFAULT_MAX_CHARS = 400_000;
/** How often an answer cut off by max_tokens may be halved again. */
const MAX_SPLIT_DEPTH = 3;

export function userMessage(page: PageInput, text: string): string {
  return [
    `Page URL: ${page.url}`,
    `Page title: ${page.title ?? ''}`,
    `Captured on: ${page.capturedAt}`,
    '',
    'Page text (between the markers):',
    '<<<PAGE',
    text,
    'PAGE>>>',
  ].join('\n');
}

type ChunkOutcome<T> =
  { kind: 'done'; promotions: T[] } | { kind: 'cut' } | { kind: 'failed'; reason: string };

/** What differs between item mode and list mode; the call, repair and chunking loop is shared. */
interface Mode<T> {
  readonly system: string;
  readonly schema: Readonly<Record<string, unknown>>;
  readonly gate: (items: readonly unknown[], text: string) => GateResultOf<T>;
  /** After a failed repair: keep what can be kept, reporting each removal. */
  readonly salvage: (
    items: readonly unknown[],
    text: string,
  ) => GateResultOf<T> & { readonly removed: readonly string[] };
  readonly merge: (lists: readonly (readonly T[])[]) => T[];
}

function parseItems(text: string): { items: unknown[] } | { error: string } {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'object' && parsed !== null && 'promotions' in parsed) {
      const list = (parsed as { promotions: unknown }).promotions;
      if (Array.isArray(list)) return { items: list };
    }
    return { error: 'the answer has no "promotions" list' };
  } catch (error) {
    return { error: `the answer is not valid JSON: ${(error as Error).message}` };
  }
}

async function run<T>(
  page: PageInput,
  deps: { readonly client: ModelClient; readonly maxChars?: number; readonly pass?: number },
  mode: Mode<T>,
): Promise<{ promotions: T[]; report: ParseReport }> {
  const report: ParseReport = {
    chunks: 0,
    repairs: 0,
    dropped: [],
    salvaged: [],
    notWritten: [],
    outOfScope: 0,
    usage: [],
  };

  const call = async (user: string): Promise<ModelReply> => {
    const reply = await deps.client.complete({
      system: mode.system,
      user,
      schema: mode.schema,
      maxTokens: MAX_OUTPUT_TOKENS,
      ...(deps.pass === undefined ? {} : { pass: deps.pass }),
    });
    if (reply.usage !== undefined) report.usage.push(reply.usage);
    return reply;
  };

  const failure = (reply: ModelReply): string | undefined => {
    if (!reply.ok) return reply.error;
    if (reply.stopReason === 'refusal') return 'the model refused (stop_reason refusal)';
    return undefined;
  };

  const extractChunk = async (text: string): Promise<ChunkOutcome<T>> => {
    const user = userMessage(page, text);
    const first = await call(user);
    const failed = failure(first);
    if (failed !== undefined) return { kind: 'failed', reason: failed };
    if (!first.ok || first.stopReason === 'max_tokens') return { kind: 'cut' };

    let parsed = parseItems(first.text);
    const gated = 'items' in parsed ? mode.gate(parsed.items, text) : undefined;
    if (gated !== undefined && gated.rejected.length === 0) {
      report.notWritten.push(...(gated.notWritten ?? []));
      report.outOfScope += gated.outOfScope ?? 0;
      return { kind: 'done', promotions: gated.accepted };
    }

    const problems =
      gated === undefined
        ? ['error' in parsed ? parsed.error : 'unreadable answer']
        : gated.rejected.map((r) => `promotion ${r.index} "${r.name}": ${r.reasons.join('; ')}`);
    report.repairs += 1;
    const repair = await call(
      [
        user,
        '',
        'Your previous answer had these problems:',
        ...problems.map((p) => `- ${p}`),
        '',
        'Previous answer:',
        first.text,
        '',
        'Return the complete corrected answer for the whole page.',
      ].join('\n'),
    );
    const repairFailed = failure(repair);
    if (repairFailed !== undefined) return { kind: 'failed', reason: repairFailed };
    if (!repair.ok || repair.stopReason === 'max_tokens') return { kind: 'cut' };

    parsed = parseItems(repair.text);
    if ('error' in parsed) return { kind: 'failed', reason: `repair: ${parsed.error}` };
    const kept = mode.salvage(parsed.items, text);
    report.salvaged.push(...kept.removed);
    report.notWritten.push(...(kept.notWritten ?? []));
    report.outOfScope += kept.outOfScope ?? 0;
    for (const r of kept.rejected) report.dropped.push({ name: r.name, reasons: r.reasons });
    return { kind: 'done', promotions: kept.accepted };
  };

  const extractAll = async (texts: readonly string[], depth: number): Promise<T[][] | string> => {
    const results: T[][] = [];
    for (const text of texts) {
      const outcome = await extractChunk(text);
      if (outcome.kind === 'failed') return outcome.reason;
      if (outcome.kind === 'done') {
        report.chunks += 1;
        results.push(outcome.promotions);
        continue;
      }
      const parts = halve(text);
      if (depth >= MAX_SPLIT_DEPTH || parts.length < 2) {
        return 'the answer was cut off by max_tokens even after splitting the page';
      }
      const nested = await extractAll(parts, depth + 1);
      if (typeof nested === 'string') return nested;
      results.push(...nested);
    }
    return results;
  };

  const outcome = await extractAll(
    splitAtHeadings(page.text, deps.maxChars ?? DEFAULT_MAX_CHARS),
    0,
  );
  if (typeof outcome === 'string') {
    report.failed = outcome;
    return { promotions: [], report };
  }
  return { promotions: mode.merge(outcome), report };
}

/**
 * Item mode: one promotion's own page into ParsedPromotions (logic answers, values, raw_text).
 * The page is numbered once, before any split, so every chunk keeps the global line numbers the
 * model's raw_lines refer to.
 */
export async function extractPromotions(
  page: PageInput,
  deps: ExtractDeps,
): Promise<{ promotions: ParsedPromotion[]; report: ParseReport }> {
  const ctx = (text: string) => ({ verticals: deps.verticals, text });
  const numbered = { ...page, text: numberLines(page.text) };
  const mode: Mode<ParsedPromotion> = {
    system: buildInstructions(),
    schema: outputJsonSchema(),
    gate: (items, text) => gate(items, ctx(text)),
    salvage: (items, text) => salvage(items, ctx(text)),
    merge: mergePromotions,
  };
  if ((deps.passes ?? 1) === 1) return run(numbered, deps, mode);

  // Both passes start together (one batch when batched). allSettled, so a pending or failed call in
  // one pass does not stop the other pass from making its own call.
  const settled = await Promise.allSettled([
    run(numbered, deps, mode),
    run(numbered, { ...deps, pass: 2 }, mode),
  ]);
  const rejected = settled.find((s) => s.status === 'rejected');
  if (rejected !== undefined) throw rejected.reason;
  const [first, second] = settled.map(
    (s) =>
      (s as PromiseFulfilledResult<{ promotions: ParsedPromotion[]; report: ParseReport }>).value,
  ) as [
    { promotions: ParsedPromotion[]; report: ParseReport },
    { promotions: ParsedPromotion[]; report: ParseReport },
  ];
  const report: ParseReport = {
    chunks: first.report.chunks + second.report.chunks,
    repairs: first.report.repairs + second.report.repairs,
    dropped: [...first.report.dropped, ...second.report.dropped],
    salvaged: [...first.report.salvaged, ...second.report.salvaged],
    notWritten: first.report.notWritten,
    outOfScope: first.report.outOfScope,
    usage: [...first.report.usage, ...second.report.usage],
  };
  // A page is read only when both passes read it: one pass alone is not a consensus.
  const failed = [first.report.failed, second.report.failed]
    .map((f, i) => (f === undefined ? undefined : `pass ${i + 1}: ${f}`))
    .filter((f) => f !== undefined);
  if (failed.length > 0)
    return { promotions: [], report: { ...report, failed: failed.join('; ') } };
  const agreed = consensus(first.promotions, second.promotions, {
    fields: deps.consensusFields ?? CONSENSUS_FIELDS,
  });
  return {
    promotions: agreed.promotions,
    report: { ...report, consensusDropped: agreed.dropped, unsure: agreed.unsure },
  };
}

/** List mode: the names of the promotions a list page lists. Never logic, terms or values. */
export async function listPromotions(
  page: PageInput,
  deps: { readonly client: ModelClient; readonly maxChars?: number },
): Promise<{ promotions: ListedPromotion[]; report: ParseReport }> {
  return run(page, deps, {
    system: buildListInstructions(),
    schema: listOutputJsonSchema(),
    gate: listGate,
    salvage: (items, text) => ({ ...listGate(items, text), removed: [] }),
    merge: (lists) => lists.flat(),
  });
}
