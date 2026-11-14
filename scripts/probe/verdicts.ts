/**
 * Reads fixtures/probe/verdicts.md and checks the S02 acceptance conditions that do not need
 * the network: no `?` left, the headline is a number that matches the table, and every `ssr` /
 * `endpoint` verdict has a re-fetch request that passed in the saved report.
 */
import type { ProbeRequest } from './refetch.ts';
import { refetchReportSchema } from './refetch.ts';

export const VERDICTS = ['ssr', 'endpoint', 'browser', 'geo', '?'] as const;
export type Verdict = (typeof VERDICTS)[number];

export interface VerdictRow {
  readonly site: string;
  readonly level: 'list' | 'item';
  readonly verdict: Verdict;
  readonly measured: string;
}

export interface Verdicts {
  readonly rows: readonly VerdictRow[];
  readonly headline: string;
}

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim().replace(/^`(.*)`$/, '$1'));

export function parseVerdicts(markdown: string): Verdicts {
  const lines = markdown.split('\n');
  const start = lines.findIndex((l) => /^## Targets/.test(l));
  if (start === -1) throw new Error('verdicts.md: "## Targets" section not found.');
  const header = lines.findIndex((l, i) => i > start && /^\|\s*Site\s*\|/.test(l));
  if (header === -1) throw new Error('verdicts.md: the Targets table has no header row.');

  const rows: VerdictRow[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith('|')) break;
    const [site = '', level = '', verdict = '', , measured = ''] = cells(line);
    if (level !== 'list' && level !== 'item') {
      throw new Error(`verdicts.md: row "${site}" has level "${level}", expected list or item.`);
    }
    if (!(VERDICTS as readonly string[]).includes(verdict)) {
      throw new Error(`verdicts.md: ${site} ${level} has unknown verdict "${verdict}".`);
    }
    rows.push({ site, level, verdict: verdict as Verdict, measured });
  }

  const headline =
    /\*\*Share of `list` pages fetchable server-side without a browser: (.*?)\*\*/.exec(
      markdown,
    )?.[1] ?? '';
  return { rows, headline };
}

const key = (site: string, level: string) => `${site} ${level}`;

export function checkProbe(
  verdicts: Verdicts,
  requests: readonly ProbeRequest[],
  report: unknown,
): string[] {
  const errors: string[] = [];

  for (const row of verdicts.rows) {
    if (row.verdict === '?') errors.push(`${key(row.site, row.level)}: not measured yet (?)`);
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(row.measured)) {
      errors.push(`${key(row.site, row.level)}: no measurement date`);
    }
  }

  const lists = verdicts.rows.filter((r) => r.level === 'list');
  const fetchable = lists.filter((r) => r.verdict === 'ssr' || r.verdict === 'endpoint').length;
  const stated = /^(\d+) of (\d+) = \d+%$/.exec(verdicts.headline);
  if (stated === null) {
    errors.push(`headline is not a number ("${verdicts.headline}"); expected "N of M = P%"`);
  } else if (Number(stated[1]) !== fetchable || Number(stated[2]) !== lists.length) {
    errors.push(
      `headline says ${stated[1]} of ${stated[2]}; the table says ${fetchable} of ${lists.length}`,
    );
  }

  const needed = new Map(
    verdicts.rows
      .filter((r) => r.verdict === 'ssr' || r.verdict === 'endpoint')
      .map((r) => [key(r.site, r.level), r] as const),
  );
  const verdictOf = new Map(verdicts.rows.map((r) => [key(r.site, r.level), r.verdict] as const));
  for (const r of requests) {
    const k = key(r.site, r.level);
    if (!needed.has(k)) {
      errors.push(
        `${k}: has a re-fetch request but its verdict is ${verdictOf.get(k) ?? 'missing'}`,
      );
    }
  }
  const byKey = new Map(requests.map((r) => [key(r.site, r.level), r] as const));
  for (const k of needed.keys()) {
    if (!byKey.has(k)) errors.push(`${k}: ssr/endpoint verdict has no request in requests.json`);
  }

  if (report === undefined) {
    errors.push('no re-fetch report: run `pnpm verify:s02` (needs the network, VPN off)');
    return errors;
  }
  const parsed = refetchReportSchema.safeParse(report);
  if (!parsed.success) {
    errors.push('re-fetch report is malformed: run `pnpm verify:s02` again');
    return errors;
  }
  const results = new Map(parsed.data.results.map((r) => [key(r.site, r.level), r] as const));
  for (const [k, request] of byKey) {
    const result = results.get(k);
    if (result === undefined || result.url !== request.url || result.method !== request.method) {
      errors.push(`${k}: the report is for another request; re-run \`pnpm verify:s02\``);
    } else if (!result.ok) {
      errors.push(`${k}: re-fetch failed (${result.detail})`);
    }
  }
  return errors;
}
