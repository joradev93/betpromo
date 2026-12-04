/**
 * The tools the chat model may call. `propose_change` and `check_change` carry a patch (the one
 * write path, decision 32); `draft_text` carries text that is shown to the operator and never
 * becomes promotion content; `list_promotions` and `get_promotion` read the operator's other
 * promotions (spec §3a) and write nothing. The JSON schemas are strict-ready: no extra keys, every
 * object closed. Validation of the patch itself stays in `patchSchema`, so field-kind checks live
 * in one place.
 *
 * The three change tools (`propose_change`, `check_change`, `create_draft`) are sent without strict
 * mode: with the level operations their compiled grammar was too large for the API, a 400 on every
 * chat call (2026-12-04). Their input is held to the same shape by `parseToolInput`, and a refused
 * input goes back to the model in plain words. The other tools stay strict.
 */
import type { ComplianceReport } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import { z } from 'zod';
import { checkGenerated, complianceLine, newlyBroken, whyRefused } from '../chat.ts';
import { moneyOf } from './money.ts';
import type { Patch, PatchOp } from '../patch.ts';
import {
  PATCHABLE_COMPONENT_FIELDS,
  PATCHABLE_PROMOTION_FIELDS,
  applyPatch,
  patchSchema,
} from '../patch.ts';
import { removedWords } from '../repair.ts';
import type { ComplianceContext, Reason } from '../types.ts';
import type { DraftKind } from './events.ts';
import type { LibraryFilter } from './library.ts';
import type { ToolDefinition } from './model.ts';

export const TOOL_NAMES = {
  propose: 'propose_change',
  check: 'check_change',
  draft: 'draft_text',
  list: 'list_promotions',
  get: 'get_promotion',
  create: 'create_draft',
  ask: 'ask_approval',
} as const;

const LIBRARY_FILTERS = ['all', 'own', 'generated'] as const satisfies readonly LibraryFilter[];

const DRAFT_KINDS = ['headline', 'copy', 'terms'] as const satisfies readonly DraftKind[];

const PATCHABLE_FIELDS: readonly string[] = [
  ...new Set([...PATCHABLE_COMPONENT_FIELDS, ...PATCHABLE_PROMOTION_FIELDS]),
];

const VALUE_KINDS = [
  { type: 'number' },
  { type: 'string' },
  { type: 'boolean' },
  { type: 'null' },
  // Eligible games: a list of game names (owner decision 2026-12-02).
  { type: 'array', items: { type: 'string' } },
] as const;

/**
 * A level's values as a list of field and value pairs, not as an object: strict tools refuse an
 * object whose keys are not listed (a 400 on every call, 2026-12-04). `toPatch` makes the object.
 * The patch schema checks each field and says in plain words which one a level cannot have.
 */
const levelValuesProperty = {
  type: 'array',
  minItems: 1,
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['field', 'value'],
    properties: {
      field: { type: 'string', enum: PATCHABLE_FIELDS },
      value: { anyOf: VALUE_KINDS },
    },
  },
} as const;

const patchProperty = {
  type: 'object',
  description:
    'The change to make: a list of operations. Use at "promotion" for a promotion-level field, or the number of the component (0 is the first). When the component states a value per level (its "levels" list), give level: the number of the level (0 is the first), one operation per level.',
  additionalProperties: false,
  required: ['ops'],
  properties: {
    ops: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['op', 'at'],
        properties: {
          op: {
            type: 'string',
            enum: ['set', 'remove', 'set_levels', 'add_level', 'remove_level'],
            description:
              'set / remove: one value (give field, and value for set). set_levels: turn a part into levels (give levels, 2 or more; the values they set leave the part). add_level: add a level after the last one of a part that has levels (give condition and values, the same value fields as the other levels). remove_level: remove one level (give level); with one level left, its values go back on the part.',
          },
          at: {
            anyOf: [{ type: 'string', enum: ['promotion'] }, { type: 'integer' }],
          },
          level: {
            type: 'integer',
            description: 'Only for a value inside one level of the component (0 is the first).',
          },
          field: { type: 'string', enum: PATCHABLE_FIELDS, description: 'For set and remove.' },
          condition: {
            type: 'string',
            description:
              'For add_level: the level\'s name, "Deposit N" or "Level N", or words the operator wrote.',
          },
          values: {
            ...levelValuesProperty,
            description:
              "For add_level: the level's values, one item per field (the fields a part may have).",
          },
          levels: {
            type: 'array',
            description: 'For set_levels: every level in order, each with condition and values.',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['condition', 'values'],
              properties: {
                condition: { type: 'string' },
                values: levelValuesProperty,
              },
            },
          },
          value: {
            anyOf: VALUE_KINDS,
            description:
              'The new value. Ignored for remove. For eligible_games, a list of game names, one item per game.',
          },
        },
      },
    },
  },
} as const;

/** The tool list sent with every model call. */
export const CHAT_TOOLS: readonly ToolDefinition[] = [
  {
    name: TOOL_NAMES.propose,
    strict: false,
    description:
      "Change the operator's promotion. The change is applied and the promotion is checked against the operator's rules. Use it when the operator asks for a change.",
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['patch', 'summary'],
      properties: {
        patch: patchProperty,
        summary: { type: 'string', description: 'One short plain sentence saying what changes.' },
      },
    },
  },
  {
    name: TOOL_NAMES.check,
    strict: false,
    description:
      'Try a change and check it against the operator\'s rules without applying it. Use it to answer "what if" questions.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['patch'],
      properties: { patch: patchProperty },
    },
  },
  {
    name: TOOL_NAMES.draft,
    strict: true,
    description:
      'Show the operator a piece of draft text (headline, marketing copy or terms). A draft is shown only; it never changes the promotion.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'text'],
      properties: {
        kind: { type: 'string', enum: DRAFT_KINDS },
        text: { type: 'string' },
      },
    },
  },
  {
    name: TOOL_NAMES.ask,
    strict: true,
    description:
      'Ask the operator to approve a change before you make it. The operator sees a confirmation card with your exact text and two buttons, Apply and Cancel. Use it every time you need a yes: never ask the operator to type yes. After it, end your reply and wait.',
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['question'],
      properties: {
        question: {
          type: 'string',
          description:
            'The exact change, in plain words with every value, for example "Set eligible games to: Slots, Pragmatic Play slots."',
        },
      },
    },
  },
  {
    name: TOOL_NAMES.create,
    strict: false,
    description:
      "Create the draft of this line from a base promotion with the discussed changes. Use it only after you discussed what to change, listed the changes and the operator said yes, and only while the line has no draft. Number components as the base promotion numbers them (0 is its first); the draft keeps only the base's components on this line, so a change to another component is refused. The draft is checked against the operator's rules.",
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['base', 'patch', 'summary'],
      properties: {
        base: {
          type: 'string',
          description:
            'The ref of the base: an own promotion (own:...), a competitor promotion (competitor:...), or "generator" for the generated draft of a gap line.',
        },
        patch: patchProperty,
        summary: { type: 'string', description: 'One short plain sentence saying what changes.' },
      },
    },
  },
  {
    name: TOOL_NAMES.list,
    strict: true,
    description:
      "List the operator's other promotions: those read from the operator's own website or documents (own), and the other generated promotions (generated). Gives a short summary of each with a ref, without the source text. Use it only when the operator asks about their other promotions.",
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['source'],
      properties: { source: { type: 'string', enum: LIBRARY_FILTERS } },
    },
  },
  {
    name: TOOL_NAMES.get,
    strict: true,
    description: `Read one of the operator's other promotions in full, with its source text (raw_text), by a ref that ${TOOL_NAMES.list} gave.`,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: ['ref'],
      properties: { ref: { type: 'string' } },
    },
  },
];

export type ToolInput =
  | { readonly tool: 'propose_change'; readonly patch: Patch; readonly summary: string }
  | { readonly tool: 'check_change'; readonly patch: Patch }
  | { readonly tool: 'draft_text'; readonly kind: DraftKind; readonly text: string }
  | { readonly tool: 'list_promotions'; readonly source: LibraryFilter }
  | { readonly tool: 'get_promotion'; readonly ref: string }
  | { readonly tool: 'ask_approval'; readonly question: string }
  | {
      readonly tool: 'create_draft';
      readonly base: string;
      readonly patch: Patch;
      readonly summary: string;
    };

const at = z.union([z.literal('promotion'), z.int().min(0)]);
const toolValues = z.array(z.strictObject({ field: z.string(), value: z.unknown() }));
const toolLevel = z.strictObject({ condition: z.string(), values: toolValues });
/** The pairs as the patch's values object; a field sent twice keeps its last value. */
const valuesOf = (pairs: z.infer<typeof toolValues>): Record<string, unknown> =>
  Object.fromEntries(pairs.map((p) => [p.field, p.value]));
const toolOp = z.strictObject({
  op: z.enum(['set', 'remove', 'set_levels', 'add_level', 'remove_level']),
  at,
  level: z.int().min(0).optional(),
  field: z.string().optional(),
  value: z.unknown().optional(),
  condition: z.string().optional(),
  values: toolValues.optional(),
  levels: z.array(toolLevel).optional(),
});
const toolPatch = z.strictObject({ ops: z.array(toolOp).min(1) });
const proposeInput = z.strictObject({ patch: toolPatch, summary: z.string().trim().min(1) });
const checkInput = z.strictObject({ patch: toolPatch });
const draftInput = z.strictObject({
  kind: z.enum(DRAFT_KINDS),
  text: z.string().trim().min(1),
});
const listInput = z.strictObject({ source: z.enum(LIBRARY_FILTERS) });
const getInput = z.strictObject({ ref: z.string().trim().min(1) });
const askInput = z.strictObject({ question: z.string().trim().min(1).max(1000) });
const createInput = z.strictObject({
  base: z
    .string()
    .trim()
    .regex(/^(own:.+|competitor:.+|generator)$/),
  patch: toolPatch,
  summary: z.string().trim().min(1),
});

/**
 * The tool's ops as a `Patch`: a remove carries no value; a level op keeps only its own keys. A
 * malformed op is passed on as it is, so the patch schema refuses it with plain words.
 */
function toPatch(ops: z.infer<typeof toolPatch>['ops']): Patch {
  return {
    ops: ops.map((o): PatchOp => {
      const level = o.level === undefined ? {} : { level: o.level };
      if (o.op === 'set_levels') {
        const levels = (o.levels ?? []).map((l) => ({
          condition: l.condition,
          values: valuesOf(l.values),
        }));
        return { op: 'set_levels', at: o.at, levels } as unknown as PatchOp;
      }
      if (o.op === 'add_level') {
        return {
          op: 'add_level',
          at: o.at,
          condition: o.condition ?? '',
          values: valuesOf(o.values ?? []),
        } as unknown as PatchOp;
      }
      if (o.op === 'remove_level') {
        return { op: 'remove_level', at: o.at, level: o.level } as unknown as PatchOp;
      }
      const field = o.field ?? '';
      return o.op === 'set'
        ? { op: 'set', at: o.at, ...level, field, value: o.value ?? null }
        : { op: 'remove', at: o.at, ...level, field };
    }),
  };
}

type Parsed = { ok: true; value: ToolInput } | { ok: false; message: string };

function parsePatch(ops: z.infer<typeof toolPatch>['ops']): { patch: Patch } | { message: string } {
  const patch = toPatch(ops);
  const checked = patchSchema.safeParse(patch);
  if (!checked.success) return { message: whyRefused(undefined, patch) };
  return { patch };
}

/** The first problem in a tool input, in plain words, so the model can correct it. */
function badInput(error: z.ZodError): string {
  const issue = error.issues[0];
  const where = issue === undefined || issue.path.length === 0 ? '' : ` at ${issue.path.join('.')}`;
  return `The tool input was not in the expected shape${where}: ${issue?.message ?? 'invalid input'}.`;
}

/** Checks what the model sent to a tool. A bad input is never applied; the message is plain words. */
export function parseToolInput(name: string, input: unknown): Parsed {
  if (name === TOOL_NAMES.propose) {
    const parsed = proposeInput.safeParse(input);
    if (!parsed.success) return { ok: false, message: badInput(parsed.error) };
    const result = parsePatch(parsed.data.patch.ops);
    if ('message' in result) return { ok: false, message: result.message };
    return {
      ok: true,
      value: { tool: 'propose_change', patch: result.patch, summary: parsed.data.summary },
    };
  }
  if (name === TOOL_NAMES.check) {
    const parsed = checkInput.safeParse(input);
    if (!parsed.success) return { ok: false, message: badInput(parsed.error) };
    const result = parsePatch(parsed.data.patch.ops);
    if ('message' in result) return { ok: false, message: result.message };
    return { ok: true, value: { tool: 'check_change', patch: result.patch } };
  }
  if (name === TOOL_NAMES.draft) {
    const parsed = draftInput.safeParse(input);
    if (!parsed.success) return { ok: false, message: badInput(parsed.error) };
    return { ok: true, value: { tool: 'draft_text', ...parsed.data } };
  }
  if (name === TOOL_NAMES.ask) {
    const parsed = askInput.safeParse(input);
    if (!parsed.success) return { ok: false, message: badInput(parsed.error) };
    return { ok: true, value: { tool: 'ask_approval', question: parsed.data.question } };
  }
  if (name === TOOL_NAMES.list) {
    const parsed = listInput.safeParse(input);
    if (!parsed.success) return { ok: false, message: badInput(parsed.error) };
    return { ok: true, value: { tool: 'list_promotions', source: parsed.data.source } };
  }
  if (name === TOOL_NAMES.get) {
    const parsed = getInput.safeParse(input);
    if (!parsed.success) return { ok: false, message: badInput(parsed.error) };
    return { ok: true, value: { tool: 'get_promotion', ref: parsed.data.ref } };
  }
  if (name === TOOL_NAMES.create) {
    const parsed = createInput.safeParse(input);
    if (!parsed.success) {
      const empty = parsed.error.issues.some((i) => i.path.join('.') === 'patch.ops');
      return {
        ok: false,
        message: empty
          ? 'No change was given, so no draft was made. A draft is created only with the changes you discussed with the operator.'
          : badInput(parsed.error),
      };
    }
    const result = parsePatch(parsed.data.patch.ops);
    if ('message' in result) return { ok: false, message: result.message };
    return {
      ok: true,
      value: {
        tool: 'create_draft',
        base: parsed.data.base,
        patch: result.patch,
        summary: parsed.data.summary,
      },
    };
  }
  return { ok: false, message: `There is no tool called ${name}.` };
}

/** A patch tried on a promotion: the patched promotion and its compliance report. */
export interface Trial {
  readonly ok: true;
  readonly promotion: ParsedPromotion;
  readonly report: ComplianceReport;
}

/**
 * Applies the patch to a copy and re-checks it, as `chatTurn` does. Nothing is stored. A patch
 * that cannot be applied returns the plain-words reason and no promotion.
 */
export async function tryPatch(
  promotion: ParsedPromotion,
  reasons: readonly Reason[],
  patch: Patch,
  compliance: ComplianceContext,
): Promise<Trial | { ok: false; message: string }> {
  let patched: ParsedPromotion;
  try {
    // Words a rule repair took out of the generated text stay out of the text rendered again.
    const ruleIds = new Set(compliance.ruleset.rules.map((r) => r.id));
    patched = applyPatch(promotion, patch, { remove: removedWords(reasons, ruleIds) });
  } catch {
    return { ok: false, message: whyRefused(promotion, patch) };
  }
  return { ok: true, promotion: patched, report: await checkGenerated(patched, compliance) };
}

/**
 * What the model reads back after a tool ran. It names every breach, and every rule or licence
 * that was not assessed, by id. It never says anything passed (CLAUDE.md rule 7).
 */
export function outcomeText(
  before: ParsedPromotion,
  trial: Trial,
  compliance: ComplianceContext,
  applied: boolean,
): string {
  const broken = newlyBroken(before, trial.report, compliance, applied);
  const notAssessed = trial.report.results
    .filter((r) => r.outcome === 'not_assessed')
    .map((r) => r.rule_id);
  return [
    applied ? 'Applied.' : 'Not applied (check only).',
    ...(broken === undefined ? [] : [broken]),
    complianceLine(trial.report),
    ...(notAssessed.length === 0 ? [] : [`Not assessed: ${notAssessed.join(', ')}.`]),
    // The figures the cards would show after the change: the chat quotes them for a what-if
    // question instead of working out its own (user test, 2026-12-04).
    `Money after the change (same model and RTP range as <money>): ${JSON.stringify(
      moneyOf('change', trial.promotion),
    )}`,
  ].join(' ');
}
