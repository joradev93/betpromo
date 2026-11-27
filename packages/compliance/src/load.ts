/**
 * The rule loader. Regulatory rules ship as data files (rules/*.json); the operator's own rules
 * (`jurisdiction: internal`) arrive as data in the same record format. Bad data throws, naming
 * the rule: a rule is never loaded half-valid.
 */
import type { Vertical } from '@betpromo/domain';
import { VERTICALS, fieldSchema } from '@betpromo/domain';
import { z } from 'zod';
import categoriesFile from '../rules/categories.json' with { type: 'json' };
import mgaFile from '../rules/mga.json' with { type: 'json' };
import ukgcFile from '../rules/ukgc.json' with { type: 'json' };
import type { Rule } from './rule.ts';
import { ruleSchema } from './rule.ts';

export const INTERNAL = 'internal';

/** Per jurisdiction: its regulated product categories and which vertical falls in which. */
const categoryMapSchema = z
  .record(
    fieldSchema('text'),
    z.strictObject({
      categories: z.array(fieldSchema('text')).min(1),
      map: z.partialRecord(z.enum(VERTICALS), fieldSchema('text')),
      unmapped: z.array(z.enum(VERTICALS)),
    }),
  )
  .superRefine((all, ctx) => {
    for (const [jurisdiction, entry] of Object.entries(all)) {
      for (const v of VERTICALS) {
        const placed = Number(entry.map[v] !== undefined) + Number(entry.unmapped.includes(v));
        if (placed !== 1) {
          ctx.addIssue({
            code: 'custom',
            path: [jurisdiction],
            message: `vertical ${v} must be either mapped or unmapped, exactly once`,
          });
        }
      }
      for (const [v, category] of Object.entries(entry.map)) {
        if (!entry.categories.includes(category)) {
          ctx.addIssue({
            code: 'custom',
            path: [jurisdiction, 'map', v],
            message: `category "${category}" is not one of ${entry.categories.join(', ')}`,
          });
        }
      }
    }
  });

export interface JurisdictionCategories {
  readonly categories: readonly string[];
  readonly map: Partial<Readonly<Record<Vertical, string>>>;
  readonly unmapped: readonly Vertical[];
}
export type CategoryMap = Readonly<Record<string, JurisdictionCategories>>;

export interface Ruleset {
  readonly rules: readonly Rule[];
  readonly categories: CategoryMap;
  byId(id: string): Rule | undefined;
}

export function bundledRegulatoryRules(): unknown[] {
  return [...(ukgcFile as unknown[]), ...(mgaFile as unknown[])];
}

export function bundledCategoryMap(): unknown {
  return categoriesFile;
}

const idOf = (raw: unknown, i: number): string => {
  const id = typeof raw === 'object' && raw !== null ? (raw as { id?: unknown }).id : undefined;
  return typeof id === 'string' ? id : `#${i + 1} (no id)`;
};

function parseRule(raw: unknown, i: number, internal: boolean): Rule {
  const id = idOf(raw, i);
  const parsed = ruleSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`rule ${id}: ${z.prettifyError(parsed.error)}`);
  const rule = parsed.data;
  if (internal && rule.jurisdiction !== INTERNAL) {
    throw new Error(`rule ${id}: an operator's own rule must have jurisdiction "${INTERNAL}"`);
  }
  if (!internal && rule.jurisdiction === INTERNAL) {
    throw new Error(`rule ${id}: a regulatory rule cannot have jurisdiction "${INTERNAL}"`);
  }
  return rule;
}

export function loadRuleset(input: {
  readonly regulatory?: readonly unknown[];
  readonly internal?: readonly unknown[];
  readonly categories?: unknown;
}): Ruleset {
  const parsedCategories = categoryMapSchema.safeParse(input.categories ?? {});
  if (!parsedCategories.success) {
    throw new Error(`category map: ${z.prettifyError(parsedCategories.error)}`);
  }
  const categories: CategoryMap = parsedCategories.data;
  const rules = [
    ...(input.regulatory ?? []).map((r, i) => parseRule(r, i, false)),
    ...(input.internal ?? []).map((r, i) => parseRule(r, i, true)),
  ];

  const byId = new Map<string, Rule>();
  for (const rule of rules) {
    if (byId.has(rule.id)) throw new Error(`rule ${rule.id}: duplicate id`);
    byId.set(rule.id, rule);
  }
  for (const rule of rules) {
    if (rule.template === 'SINGLE_PRODUCT' && categories[rule.jurisdiction] === undefined) {
      throw new Error(`rule ${rule.id}: no category map for jurisdiction ${rule.jurisdiction}`);
    }
    if (
      (rule.template === 'COPY_JUDGEMENT' || rule.template === 'TERMS_JUDGEMENT') &&
      rule.value.only_if_breach !== undefined &&
      !byId.has(rule.value.only_if_breach)
    ) {
      throw new Error(
        `rule ${rule.id}: only_if_breach names unknown rule ${rule.value.only_if_breach}`,
      );
    }
  }

  return { rules, categories, byId: (id) => byId.get(id) };
}
