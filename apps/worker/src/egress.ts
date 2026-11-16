/**
 * How requests for one competitor leave the machine (gate G6). Allowed countries differ per site
 * and the egress network itself can block (fixtures/probe/verdicts.md, "Network observations"),
 * so egress is set per scan target, never once for all.
 *
 * Only `direct` exists: the machine the worker runs on. Regional routes (VPN, proxy, servers per
 * region) wait for the owner's G6 decision (2026-11-16) and are refused until then.
 */
import type { Fetcher } from '@betpromo/manifest';
import { z } from 'zod';
import type { FetcherOptions } from './fetch-resource.ts';
import { nodeFetcher } from './fetch-resource.ts';

export const EGRESS_KINDS = ['direct'] as const;

export const egressSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('direct') }),
]);

export type Egress = z.infer<typeof egressSchema>;

export function parseEgress(input: unknown): Egress {
  const kind = (input as { kind?: unknown } | null)?.kind;
  if (typeof kind === 'string' && !(EGRESS_KINDS as readonly string[]).includes(kind)) {
    throw new Error(
      `unknown egress kind "${kind}" — only ${EGRESS_KINDS.join(', ')} is implemented until gate G6 is decided`,
    );
  }
  const result = egressSchema.safeParse(input);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
  throw new Error(`invalid egress — ${lines.join('; ')}`);
}

/** The plain HTTP fetcher (`ssr` and `endpoint` tiers) for a target's egress. */
export function fetcherFor(egress: Egress, opts: FetcherOptions = {}): Fetcher {
  switch (egress.kind) {
    case 'direct':
      return nodeFetcher(opts);
  }
}
