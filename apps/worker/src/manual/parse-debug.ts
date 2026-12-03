/**
 * Parse debug log for manual scans (owner request, 2026-12-03). When a page is not read because
 * the two readings disagreed (`not_sure`) or the parser failed (`parse_failed`), every model call
 * made for that page is written to a JSON file under `logs/scan-debug/` (git-ignored): the prompt
 * the model saw, each pass's raw answer, and a short summary of the rows each pass gave. It is for
 * the team's fixes only: never stored in the database, never shown in the web app.
 *
 * The recorder wraps the ModelClient instead of the parser, so the parser and live-parser.ts stay
 * unchanged and the parser version (parser-version.ts, the D11 key) does not move.
 */
import type { LogicAnswers } from '@betpromo/domain';
import { LOGIC_QUESTION_NAMES, rowOf } from '@betpromo/domain';
import type { ModelClient, ModelReply, ModelRequest } from '@betpromo/parser';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repository root `logs/scan-debug`, one folder per manual run. */
export const SCAN_DEBUG_DIR = fileURLToPath(
  new URL('../../../../logs/scan-debug', import.meta.url),
);

export interface RecordedCall {
  readonly pass: number;
  readonly request: ModelRequest;
  readonly reply?: ModelReply;
  /** A call that threw instead of answering (a stop or a limit, a network error). */
  readonly thrown?: string;
}

/** What one pass's answer says, per promotion: each component's logic answers and its row. */
export interface PassSummary {
  readonly pass: number;
  readonly promotions?: readonly {
    readonly name: string;
    readonly components: readonly {
      readonly row: string;
      readonly logic: Record<string, string>;
    }[];
  }[];
  /** The answer could not be read as the parser's output (cut, not JSON, an error reply). */
  readonly unreadable?: string;
}

export interface ParseDebugEntry {
  readonly at: string;
  readonly run_id: number;
  readonly item_key: string;
  readonly page_index: number;
  readonly page_name?: string;
  readonly failure: string;
  readonly detail: string;
  readonly summary: readonly PassSummary[];
  /** The page prompt both passes received (the numbered page text), written once. */
  readonly prompt?: { readonly system: string; readonly user: string };
  readonly calls: readonly {
    readonly pass: number;
    readonly reply?: ModelReply;
    readonly thrown?: string;
  }[];
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Records every call made through the wrapped client since the last `reset`. Pages are read one
 * at a time in a manual run, so the calls between two resets belong to one page.
 */
export function parseDebugRecorder(): {
  readonly wrap: (inner: ModelClient) => ModelClient;
  readonly reset: () => void;
  readonly calls: () => readonly RecordedCall[];
} {
  let calls: RecordedCall[] = [];
  return {
    wrap: (inner) => ({
      complete: async (request) => {
        const pass = request.pass ?? 1;
        try {
          const reply = await inner.complete(request);
          calls.push({ pass, request, reply });
          return reply;
        } catch (e) {
          calls.push({ pass, request, thrown: message(e) });
          throw e;
        }
      },
    }),
    reset: () => {
      calls = [];
    },
    calls: () => calls,
  };
}

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null;

/** The rows a pass's last answer gives. Best effort: a summary never fails the log. */
export function summarisePass(pass: number, calls: readonly RecordedCall[]): PassSummary {
  const last = calls.filter((c) => c.pass === pass).at(-1);
  if (last === undefined) return { pass, unreadable: 'no call' };
  if (last.thrown !== undefined) return { pass, unreadable: `threw: ${last.thrown}` };
  const reply = last.reply;
  if (reply === undefined || !reply.ok) {
    return { pass, unreadable: `error reply: ${reply === undefined ? '?' : reply.error}` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(reply.text);
  } catch {
    return { pass, unreadable: `not JSON (stop reason ${reply.stopReason})` };
  }
  const list = isObject(parsed) ? parsed['promotions'] : undefined;
  if (!Array.isArray(list)) return { pass, unreadable: 'no promotions list' };
  return {
    pass,
    promotions: list.filter(isObject).map((p) => ({
      name: typeof p['name'] === 'string' ? p['name'] : '?',
      components: (Array.isArray(p['components']) ? p['components'] : [])
        .filter(isObject)
        .map((c) => {
          const logic: Record<string, string> = {};
          const answers: Loose = {};
          for (const q of LOGIC_QUESTION_NAMES) {
            const a = c[q];
            const value = isObject(a) && typeof a['value'] === 'string' ? a['value'] : undefined;
            if (value === undefined) continue;
            logic[q] = value;
            if (value !== 'not_stated') answers[q] = a;
          }
          return { row: rowOf(answers as LogicAnswers), logic };
        }),
    })),
  };
}

export function debugEntry(
  page: {
    readonly runId: number;
    readonly itemKey: string;
    readonly index: number;
    readonly name?: string;
    readonly failure: string;
    readonly detail: string;
  },
  calls: readonly RecordedCall[],
  at: Date,
): ParseDebugEntry {
  const passes = [...new Set(calls.map((c) => c.pass))].sort((a, b) => a - b);
  const first = calls[0]?.request;
  return {
    at: at.toISOString(),
    run_id: page.runId,
    item_key: page.itemKey,
    page_index: page.index,
    ...(page.name === undefined ? {} : { page_name: page.name }),
    failure: page.failure,
    detail: page.detail,
    summary: passes.map((p) => summarisePass(p, calls)),
    ...(first === undefined ? {} : { prompt: { system: first.system, user: first.user } }),
    calls: calls.map((c) => ({
      pass: c.pass,
      ...(c.reply === undefined ? {} : { reply: c.reply }),
      ...(c.thrown === undefined ? {} : { thrown: c.thrown }),
    })),
  };
}

/** `<dir>/manual-<run>/<index>-<item key>.json`; returns the path written. */
export async function writeParseDebug(dir: string, entry: ParseDebugEntry): Promise<string> {
  const folder = join(dir, `manual-${String(entry.run_id)}`);
  const key = entry.item_key.replace(/[^A-Za-z0-9._-]+/g, '_');
  const path = join(folder, `${String(entry.page_index).padStart(3, '0')}-${key}.json`);
  await mkdir(folder, { recursive: true });
  await writeFile(path, `${JSON.stringify(entry, null, 2)}\n`, 'utf8');
  return path;
}
