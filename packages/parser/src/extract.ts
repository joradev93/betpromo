/**
 * Extraction (S03, approach A): one model call per page, validated by the gate, with one repair
 * request when something fails, and chunking when the page is long or the answer was cut off.
 * Model behaviour never throws: a refusal or an API error marks the page as failed.
 */
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import { halve, mergePromotions, splitAtHeadings } from './chunk.ts';
import { gate, salvage } from './gate.ts';
import { buildInstructions } from './instructions.ts';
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
  failed?: string;
  usage: Usage[];
}

export interface ExtractDeps {
  readonly client: ModelClient;
  readonly verticals: ReadonlySet<Vertical>;
  /** Pages longer than this are split before the first call. */
  readonly maxChars?: number;
}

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

type ChunkOutcome =
  | { kind: 'done'; promotions: ParsedPromotion[] }
  | { kind: 'cut' }
  | { kind: 'failed'; reason: string };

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

export async function extractPromotions(
  page: PageInput,
  deps: ExtractDeps,
): Promise<{ promotions: ParsedPromotion[]; report: ParseReport }> {
  const system = buildInstructions(deps.verticals);
  const schema = outputJsonSchema(deps.verticals);
  const report: ParseReport = { chunks: 0, repairs: 0, dropped: [], salvaged: [], usage: [] };

  const call = async (user: string): Promise<ModelReply> => {
    const reply = await deps.client.complete({
      system,
      user,
      schema,
      maxTokens: MAX_OUTPUT_TOKENS,
    });
    if (reply.usage !== undefined) report.usage.push(reply.usage);
    return reply;
  };

  const failure = (reply: ModelReply): string | undefined => {
    if (!reply.ok) return reply.error;
    if (reply.stopReason === 'refusal') return 'the model refused (stop_reason refusal)';
    return undefined;
  };

  const extractChunk = async (text: string): Promise<ChunkOutcome> => {
    const user = userMessage(page, text);
    const first = await call(user);
    const failed = failure(first);
    if (failed !== undefined) return { kind: 'failed', reason: failed };
    if (!first.ok || first.stopReason === 'max_tokens') return { kind: 'cut' };

    let parsed = parseItems(first.text);
    const gated =
      'items' in parsed ? gate(parsed.items, { verticals: deps.verticals, text }) : undefined;
    if (gated !== undefined && gated.rejected.length === 0)
      return { kind: 'done', promotions: gated.accepted };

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
    const kept = salvage(parsed.items, { verticals: deps.verticals, text });
    report.salvaged.push(...kept.removed);
    for (const r of kept.rejected) report.dropped.push({ name: r.name, reasons: r.reasons });
    return { kind: 'done', promotions: kept.accepted };
  };

  const extractAll = async (
    texts: readonly string[],
    depth: number,
  ): Promise<ParsedPromotion[][] | string> => {
    const results: ParsedPromotion[][] = [];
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
  return { promotions: mergePromotions(outcome), report };
}
