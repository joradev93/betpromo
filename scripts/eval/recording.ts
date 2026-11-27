/**
 * Recorded model runs (S03 design 4.7). A live run writes one recording per fixture; offline
 * scoring reads only recordings. A recording made with other instructions, another page input or
 * other active verticals is stale and must be re-run, never scored as current behaviour.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Vertical } from '@betpromo/domain';
import { VERTICALS } from '@betpromo/domain';
import { z } from 'zod';

export const RUNS_ROOT = fileURLToPath(new URL('../../fixtures/parser-runs', import.meta.url));

export const RUN_KINDS = ['full', 'sports', 'casino'] as const;
export type RunKind = (typeof RUN_KINDS)[number];
/** `agent`: answered by Claude Code subagents (agent-cli.ts) — a proxy, never the acceptance. */
export const RECORDING_SETS = ['sample', 'acceptance', 'agent'] as const;
export type RecordingSet = (typeof RECORDING_SETS)[number];

const hash = z.string().regex(/^[0-9a-f]{64}$/);

export const recordingSchema = z.strictObject({
  fixtureId: z.string().min(1),
  set: z.enum(RECORDING_SETS),
  runKind: z.enum(RUN_KINDS),
  model: z.string().min(1),
  effort: z.enum(['low', 'medium', 'high']),
  instructionsHash: hash,
  inputHash: hash,
  /**
   * The active verticals the gate scoped the run to. The prompt does not name them (instructions.ts),
   * but the gate drops components outside them before validation and repair, so a run made with
   * other verticals is not this scope's run. Recordings made before 2026-11-27 have none: they were
   * made with every product.
   */
  verticals: z.array(z.enum(VERTICALS)).optional(),
  createdAt: z.iso.datetime(),
  batch: z.boolean(),
  /** The parser's validated output, as returned (scored after re-validation). */
  promotions: z.array(z.unknown()),
  report: z.unknown(),
  /** Every model reply of the run, for audit: the text, or the error. */
  replies: z.array(z.unknown()),
  costUsd: z.number().min(0),
});
export type Recording = z.infer<typeof recordingSchema>;

export function recordingPath(
  root: string,
  set: RecordingSet,
  runKind: RunKind,
  fixtureId: string,
): string {
  return join(root, set, runKind, `${fixtureId}.json`);
}

export function writeRecording(root: string, rec: Recording): void {
  const path = recordingPath(root, rec.set, rec.runKind, rec.fixtureId);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(recordingSchema.parse(rec), null, 2)}\n`);
}

export function readRecording(
  root: string,
  set: RecordingSet,
  runKind: RunKind,
  fixtureId: string,
): Recording | undefined {
  const path = recordingPath(root, set, runKind, fixtureId);
  if (!existsSync(path)) return undefined;
  return recordingSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
}

export const inputHashOf = (input: string): string =>
  createHash('sha256').update(input).digest('hex');

/** Stale: made with other instructions, another page input, or other active verticals. */
export function isStale(
  rec: Recording,
  instructionsHash: string,
  inputHash: string,
  verticals: ReadonlySet<Vertical>,
): boolean {
  const scoped = rec.verticals;
  const sameVerticals =
    scoped !== undefined &&
    scoped.length === verticals.size &&
    scoped.every((v) => verticals.has(v));
  return rec.instructionsHash !== instructionsHash || rec.inputHash !== inputHash || !sameVerticals;
}
