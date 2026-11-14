/**
 * S02 re-fetch check (throwaway, not production code): repeats every `ssr` / `endpoint`
 * verdict as a plain HTTP request — no browser, no cookies — and records whether the content
 * is still there. Requests are spaced out: a burst would measure the rate limiter.
 */
import { z } from 'zod';

const textExpect = z.strictObject({
  type: z.literal('text'),
  contains: z.array(z.string().min(1)).min(1),
});
const jsonExpect = z.strictObject({
  type: z.literal('json'),
  /** Dot path to the list of promotions (or to a single promotion object). */
  listAt: z.string().min(1),
  minItems: z.int().min(1),
  itemHas: z.string().min(1),
});
export type Expectation = z.infer<typeof textExpect> | z.infer<typeof jsonExpect>;

export const probeRequestSchema = z.strictObject({
  site: z.string().min(1),
  level: z.enum(['list', 'item']),
  method: z.enum(['GET', 'POST']),
  url: z.url(),
  body: z.string().exactOptional(),
  contentType: z.string().exactOptional(),
  expect: z.discriminatedUnion('type', [textExpect, jsonExpect]),
});
export type ProbeRequest = z.infer<typeof probeRequestSchema>;
export const probeRequestsSchema = z.array(probeRequestSchema).min(1);

export const refetchResultSchema = z.strictObject({
  site: z.string(),
  level: z.enum(['list', 'item']),
  method: z.enum(['GET', 'POST']),
  url: z.string(),
  ok: z.boolean(),
  status: z.int(),
  detail: z.string(),
});
export type RefetchResult = z.infer<typeof refetchResultSchema>;
export const refetchReportSchema = z.strictObject({
  ranAt: z.iso.datetime(),
  results: z.array(refetchResultSchema),
});
export type RefetchReport = z.infer<typeof refetchReportSchema>;

function at(value: unknown, path: string): unknown {
  let current = value;
  for (const key of path.split('.')) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/** Decides whether one response still carries the promotion content the verdict relied on. */
export function matchResponse(
  expect: Expectation,
  status: number,
  body: string,
): { ok: boolean; detail: string } {
  if (status !== 200) return { ok: false, detail: `HTTP ${status}` };

  if (expect.type === 'text') {
    const missing = expect.contains.filter((marker) => !body.includes(marker));
    return missing.length === 0
      ? { ok: true, detail: `all ${expect.contains.length} markers found` }
      : { ok: false, detail: `missing marker(s): ${missing.join(', ')}` };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, detail: 'response is not JSON' };
  }
  const found = at(parsed, expect.listAt);
  const items = Array.isArray(found) ? found : found === undefined ? [] : [found];
  const withField = items.filter(
    (item) => typeof item === 'object' && item !== null && expect.itemHas in item,
  );
  if (withField.length < expect.minItems) {
    return {
      ok: false,
      detail: `${withField.length} items with ${expect.itemHas} at ${expect.listAt}, need ${expect.minItems}`,
    };
  }
  return { ok: true, detail: `${withField.length} items with ${expect.itemHas}` };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs every request once, in order, waiting `spacingMs` between them. Never throws. */
export async function refetchAll(
  requests: readonly ProbeRequest[],
  spacingMs: number,
): Promise<RefetchReport> {
  const results: RefetchResult[] = [];
  for (const [i, r] of requests.entries()) {
    if (i > 0) await sleep(spacingMs);
    const base = { site: r.site, level: r.level, method: r.method, url: r.url };
    try {
      const response = await fetch(r.url, {
        method: r.method,
        ...(r.body === undefined ? {} : { body: r.body }),
        ...(r.contentType === undefined ? {} : { headers: { 'Content-Type': r.contentType } }),
        redirect: 'follow',
        signal: AbortSignal.timeout(30_000),
      });
      const body = await response.text();
      results.push({
        ...base,
        status: response.status,
        ...matchResponse(r.expect, response.status, body),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      results.push({ ...base, status: 0, ok: false, detail: `request failed: ${reason}` });
    }
  }
  return { ranAt: new Date().toISOString(), results };
}
