/**
 * The G4 records (gate G4, owner decisions D12–D14): files under fixtures/recon/ written only by
 * commands a human ran against the real sites, or by the owner by hand (the human list).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const RECON_DIR = fileURLToPath(new URL('../../fixtures/recon/', import.meta.url));

/** The live sites of the corpus on 2026-11-16 (docs/phases/S07-extension.md). */
export const LIVE_DOMAINS = ['vbet.am', 'totogaming.am', 'adjarabet.am', 'daznbet.fr'] as const;

export type RecordKind = 'manifest' | 'human' | 'replays';

export const recordPath = (dir: string, domain: string, kind: RecordKind): string =>
  join(dir, `${domain}.${kind}.json`);

const text = z.string().refine((s) => s.trim() !== '', 'must not be blank');

export const humanEntrySchema = z
  .strictObject({ name: text.exactOptional(), url: text.exactOptional() })
  .refine((e) => e.name !== undefined || e.url !== undefined, 'an entry needs a name or a url');
export type HumanEntry = z.infer<typeof humanEntrySchema>;

/** Written by the owner on the day of G4: the promotions a person sees on the list page (D13). */
export const humanListSchema = z.strictObject({
  counted_at: z.iso.datetime(),
  counted_by: z.literal('owner'),
  entries: z.array(humanEntrySchema).min(1),
});
export type HumanList = z.infer<typeof humanListSchema>;

const runItem = z.strictObject({ key: z.string(), name: text.exactOptional(), page_url: text });
export type RunItem = z.infer<typeof runItem>;

export const runSchema = z.strictObject({
  at: z.string(),
  complete: z.boolean(),
  count: z.int().min(0).exactOptional(),
  items: z.array(runItem),
  unrendered: z.array(
    z.strictObject({ key: z.string(), name: text.exactOptional(), reason: text }),
  ),
});
export type Run = z.infer<typeof runSchema>;

export const replaysSchema = z.strictObject({ runs: z.array(runSchema) });

export function readJson(path: string): unknown {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as unknown) : undefined;
}
