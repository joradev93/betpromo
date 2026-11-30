import { z } from 'zod';
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES } from '../uploads/limits.ts';
import { normaliseCompetitor } from './domain.ts';
import { normaliseLicence } from './licences.ts';

/** The MVP enables only these products (CLAUDE.md, MVP scope). */
const SELECTABLE_PRODUCTS = ['casino', 'live_casino'] as const;

const httpUrl = z.string().refine((v) => {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}, 'Use an http or https address.');

/**
 * Validates the draft-derived create input. The server action passes the limit and adds
 * `competitorLimit` to the parsed value (see `CreateInput`).
 */
export function createInputSchema(limit: number) {
  return z
    .object({
      company: z.string().trim().min(1).max(200),
      region: z.string().trim().min(1).max(100),
      licences: z
        .array(z.string().trim().min(1).max(60).transform(normaliseLicence))
        .refine(
          (l) => new Set(l.map((x) => x.toLowerCase())).size === l.length,
          'Duplicate licence.',
        ),
      products: z
        .array(z.enum(SELECTABLE_PRODUCTS))
        .min(1)
        .refine((p) => new Set(p).size === p.length, 'Duplicate product.'),
      hasWebsite: z.boolean().optional(),
      promotionsUrl: z.preprocess(
        (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
        httpUrl.optional(),
      ),
      files: z
        .array(
          z.object({
            id: z.uuid(),
            name: z.string().min(1).max(255),
            size: z.number().int().nonnegative().max(MAX_UPLOAD_BYTES),
          }),
        )
        .max(MAX_UPLOAD_FILES),
      // At least one: without a competitor there is nothing to compare or watch (owner decision,
      // 2026-11-30).
      competitors: z
        .array(z.object({ url: httpUrl, domain: z.string().min(1) }))
        .min(1)
        .max(limit),
    })
    .superRefine((v, ctx) => {
      const domains: string[] = [];
      v.competitors.forEach((c, i) => {
        const n = normaliseCompetitor(c.url);
        if (!n.ok || n.domain !== c.domain) {
          ctx.addIssue({
            code: 'custom',
            path: ['competitors', i],
            message: 'The domain does not match the address.',
          });
        } else {
          domains.push(n.domain);
        }
      });
      if (new Set(domains).size !== domains.length) {
        ctx.addIssue({ code: 'custom', path: ['competitors'], message: 'Duplicate domain.' });
      }
      if (v.promotionsUrl !== undefined) {
        const own = normaliseCompetitor(v.promotionsUrl);
        if (own.ok && domains.includes(own.domain)) {
          ctx.addIssue({
            code: 'custom',
            path: ['competitors'],
            message: 'A competitor cannot be your own website.',
          });
        }
      }
    });
}

export type CreateInput = z.infer<ReturnType<typeof createInputSchema>> & {
  competitorLimit: number;
};
