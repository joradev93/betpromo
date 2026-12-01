/**
 * COPY_JUDGEMENT and TERMS_JUDGEMENT: a model is handed one rule and asked whether this promotion
 * breaches it. It never supplies a rule; it always returns the rule id (decision 28). An answer
 * that names another rule, or quotes words that are not in the text, is not used.
 *
 * The engine never builds a model client itself (owner decision D10): the caller passes a
 * factory, called only when a judgement rule actually reaches the model. Mechanical rules
 * therefore never cause a model client to exist.
 */
import type { ParsedPromotion } from '@betpromo/domain';
import { z } from 'zod';
import type { RuleResult } from './result.ts';
import { breach, noBreach, notApplicable, notAssessed } from './result.ts';
import type { RuleOf } from './rule.ts';
import type { TermsLookup } from './terms.ts';

export interface JudgeRequest {
  /** `document` is absent for an own rule with no policy document (decisions.md, 2026-12-01). */
  readonly rule: { readonly id: string; readonly text: string; readonly document?: string };
  readonly promotion_text: string;
  readonly terms_text?: string;
}

const answerSchema = z.strictObject({
  rule_id: z.string(),
  verdict: z.enum(['breach', 'no_breach', 'cannot_tell']),
  reason: z.string(),
  evidence: z.string().exactOptional(),
});
export type JudgeAnswer = z.infer<typeof answerSchema>;

export interface Judge {
  judge(req: JudgeRequest): Promise<JudgeAnswer>;
}
export type JudgeFactory = () => Judge;

/** The model view this package needs; the parser's ModelClient (packages/parser) fits it. */
export interface JudgeModelClient {
  complete(req: {
    readonly system: string;
    readonly user: string;
    readonly schema: Readonly<Record<string, unknown>>;
    readonly maxTokens: number;
  }): Promise<
    { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string }
  >;
}

const SYSTEM = [
  'You check one promotion against one compliance rule.',
  'Judge only the rule you are given. Do not apply any other rule, regulation or knowledge of gambling law.',
  'Answer with the id of the rule you were given.',
  'Say "breach" only when the text clearly breaches the rule, and put the exact words of the text that show it in "evidence".',
  'Say "no_breach" when the text clearly does not breach it.',
  'Otherwise say "cannot_tell".',
  'Give a one-sentence reason in plain English.',
].join('\n');

const ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    rule_id: { type: 'string' },
    verdict: { type: 'string', enum: ['breach', 'no_breach', 'cannot_tell'] },
    reason: { type: 'string' },
    evidence: { type: 'string' },
  },
  required: ['rule_id', 'verdict', 'reason'],
  additionalProperties: false,
} as const;

function userMessage(req: JudgeRequest): string {
  const parts = [
    req.rule.document === undefined
      ? `Rule ${req.rule.id}:`
      : `Rule ${req.rule.id} (${req.rule.document}):`,
    req.rule.text,
    '',
    'Promotion text:',
    req.promotion_text,
  ];
  if (req.terms_text !== undefined) parts.push('', 'Linked terms:', req.terms_text);
  return parts.join('\n');
}

/** A Judge backed by a language model. Throws when the call fails or the answer is malformed. */
export function modelJudge(client: JudgeModelClient): Judge {
  return {
    async judge(req) {
      const reply = await client.complete({
        system: SYSTEM,
        user: userMessage(req),
        schema: ANSWER_JSON_SCHEMA,
        maxTokens: 1024,
      });
      if (!reply.ok) throw new Error(`judge call failed: ${reply.error}`);
      return answerSchema.parse(JSON.parse(reply.text));
    },
  };
}

const normalise = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase();

async function termsText(
  promotion: ParsedPromotion,
  lookup: TermsLookup | undefined,
): Promise<string | undefined> {
  if (promotion.terms_url === undefined || lookup === undefined) return undefined;
  try {
    const answer = await lookup(promotion.terms_url);
    return answer.reachable ? answer.text : undefined;
  } catch {
    return undefined;
  }
}

export async function checkJudgement(
  rule: RuleOf<'COPY_JUDGEMENT'> | RuleOf<'TERMS_JUDGEMENT'>,
  promotion: ParsedPromotion,
  ctx: {
    readonly judge?: JudgeFactory;
    readonly terms?: TermsLookup;
    readonly prior: ReadonlyMap<string, RuleResult>;
  },
): Promise<RuleResult> {
  const base = rule.value.only_if_breach;
  if (base !== undefined && ctx.prior.get(base)?.outcome !== 'breach') {
    return notApplicable(rule, 'exception_not_triggered');
  }

  let terms: string | undefined;
  if (rule.template === 'TERMS_JUDGEMENT') {
    terms = await termsText(promotion, ctx.terms);
    if (terms === undefined) {
      return notAssessed(rule, 'terms_text_unavailable', 'The linked terms could not be read.');
    }
  }
  if (ctx.judge === undefined) {
    return notAssessed(rule, 'no_model', 'This rule needs a reading by the model; none was run.');
  }

  const request: JudgeRequest = {
    rule: {
      id: rule.id,
      text: rule.text,
      ...(rule.document !== undefined && { document: rule.document }),
    },
    promotion_text: promotion.raw_text,
    ...(terms !== undefined && { terms_text: terms }),
  };
  let judge: Judge;
  try {
    judge = ctx.judge();
  } catch {
    return notAssessed(
      rule,
      'no_model',
      'This rule needs a reading by the model; it could not be started.',
    );
  }
  let answer: JudgeAnswer;
  try {
    answer = await judge.judge(request);
  } catch {
    return notAssessed(rule, 'model_answer_invalid', 'The model gave no usable answer.');
  }

  if (answer.rule_id !== rule.id) {
    return notAssessed(rule, 'model_answer_invalid', `The model answered for ${answer.rule_id}.`);
  }
  if (answer.verdict === 'cannot_tell')
    return notAssessed(rule, 'model_cannot_tell', answer.reason);
  if (answer.verdict === 'no_breach') return noBreach(rule);

  const evidence = answer.evidence;
  const source = normalise(`${promotion.raw_text}\n${terms ?? ''}`);
  if (evidence === undefined || evidence.trim() === '' || !source.includes(normalise(evidence))) {
    return notAssessed(
      rule,
      'model_answer_invalid',
      'The model flagged a breach without quoting words of the text.',
    );
  }
  return breach(rule, answer.reason, evidence);
}
