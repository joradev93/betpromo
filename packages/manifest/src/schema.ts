/**
 * The site manifest, version 1 (S07; owner decisions D5, D6, D8 of 2026-11-16). The one
 * implementation of the format: the extension writes it, the worker replays it, both import it
 * from here. It says, per list of promotions, how to fetch the list (cascade tier and request),
 * how to find every promotion in it (a rule, never a stored list of URLs) and how to reach each
 * promotion's own page. Item rules and templates are data; no code is ever stored in a manifest.
 */
import type { Vertical } from '@betpromo/domain';
import { VERTICALS } from '@betpromo/domain';
import { z } from 'zod';
import { templateProblem } from './template.ts';

/** The cascade tiers (fixtures/probe/verdicts.md), cheapest first. */
export const TIERS = ['ssr', 'endpoint', 'browser'] as const;
export type Tier = (typeof TIERS)[number];

/** The page patterns of spec stage 07, used only to reach lists and items. */
export const PAGE_PATTERNS = [
  'static_grid',
  'tab_filter',
  'modal',
  'side_drawer',
  'paginated',
  'client_rendered',
  'login_gated',
] as const;
export type PagePattern = (typeof PAGE_PATTERNS)[number];

/** Pages followed per list at most (D6). */
export const MAX_PAGES = 20;

const isHttpUrl = (s: string): boolean => {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

const httpUrl = z.string().refine(isHttpUrl, 'must be an absolute http(s) URL');

const template = z.string().superRefine((s, ctx) => {
  const problem = templateProblem(s);
  if (problem !== undefined) ctx.addIssue({ code: 'custom', message: problem });
  if (s.trim() === '') ctx.addIssue({ code: 'custom', message: 'empty template' });
});

/** A group with a quantifier inside, quantified again: catastrophic backtracking (ReDoS). */
const NESTED_QUANTIFIER = /\((?:[^()\\]|\\.|\((?:[^()\\]|\\.)*\))*[+*}](?:[^()\\]|\\.)*\)\s*[+*{]/;

/** What is wrong with a stored regex rule, or undefined. It is replayed server-side (I8). */
export function regexProblem(source: string): string | undefined {
  try {
    new RegExp(source, 'u');
  } catch {
    return 'regex does not compile';
  }
  return NESTED_QUANTIFIER.test(source)
    ? 'regex has a nested quantifier (can backtrack forever)'
    : undefined;
}

const text = z.string().refine((s) => s.trim() !== '', 'must not be blank');
const method = z.enum(['GET', 'POST']);

const requestSpec = z.strictObject({
  method,
  url: httpUrl,
  body: z.string().exactOptional(),
  content_type: text.exactOptional(),
});

const itemSource = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('json'),
    list_at: text,
    key_at: text,
    name_at: text.exactOptional(),
    vertical_at: text.exactOptional(),
  }),
  z.strictObject({ kind: z.literal('html_links'), selector: text }),
  z
    .strictObject({
      kind: z.literal('text_regex'),
      regex: text.max(2000),
      key_group: text,
    })
    .superRefine((s, ctx) => {
      const problem = regexProblem(s.regex);
      if (problem !== undefined)
        ctx.addIssue({ code: 'custom', path: ['regex'], message: problem });
      else if (!s.regex.includes(`(?<${s.key_group}>`)) {
        ctx.addIssue({
          code: 'custom',
          path: ['key_group'],
          message: 'key_group is not a named group of the regex',
        });
      }
    }),
]);

const itemTarget = z.strictObject({
  page_url: template,
  fetch: z.strictObject({
    tier: z.enum(TIERS),
    request: z.strictObject({
      method,
      url: template,
      body: template.exactOptional(),
      content_type: text.exactOptional(),
    }),
    content: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('html') }),
      z.strictObject({ kind: z.literal('json'), fields: z.array(text).min(1) }),
    ]),
  }),
});

const paging = z.strictObject({
  in: z.enum(['query', 'form_body', 'json_body']),
  param: text,
  first: z.int().min(0),
  end: z.union([
    z.strictObject({ has_next_at: text }),
    z.strictObject({ last_page_at: text }),
    z.strictObject({ empty_list: z.literal(true) }),
  ]),
  max_pages: z.int().min(1).max(MAX_PAGES),
});

const vertical = z.enum(VERTICALS);

const listResource = z.strictObject({
  id: text,
  page_url: httpUrl,
  vertical,
  tier: z.enum(TIERS),
  request: requestSpec,
  paging: paging.exactOptional(),
  items: itemSource,
  item: itemTarget,
  observed_count: z.int().min(0),
  patterns: z.array(z.enum(PAGE_PATTERNS)),
});

export const siteManifestSchema = z.strictObject({
  version: z.literal(1),
  domain: z.string().regex(/^(?!www\.)[a-z0-9-]+(\.[a-z0-9-]+)+$|^127\.0\.0\.1$|^localhost$/),
  learned_at: z.iso.datetime({ offset: true }),
  lists: z.array(listResource).min(1),
  /** The verticals this reconnaissance read (owner decision D15). */
  scope: z.array(vertical).min(1),
  skipped: z.array(
    z.strictObject({ label: text, vertical, reason: z.enum(['inactive_vertical', 'unreadable']) }),
  ),
  no_own_page: z.array(z.strictObject({ key: text, name: text.exactOptional(), reason: text })),
  log: z.array(z.string()),
});

export type SiteManifest = z.infer<typeof siteManifestSchema>;
export type ListResource = SiteManifest['lists'][number];
export type RequestSpec = z.infer<typeof requestSpec>;
export type ItemSource = ListResource['items'];
export type ItemTarget = ListResource['item'];
export type Paging = z.infer<typeof paging>;
export type ItemContent = ItemTarget['fetch']['content'];
export type { Vertical };

/** Validates a manifest; the error message names the failing path (`lists.0.tier`). */
export function parseManifest(input: unknown): SiteManifest {
  const result = siteManifestSchema.safeParse(input);
  if (result.success) return result.data;
  const lines = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);
  throw new Error(`invalid site manifest — ${lines.join('; ')}`);
}

/** Two-space JSON in schema key order, with a trailing newline: equal manifests, equal bytes. */
export function serialiseManifest(m: SiteManifest): string {
  return `${JSON.stringify(parseManifest(m), null, 2)}\n`;
}
