import { describe, expect, it } from 'vitest';
import type { Judge, JudgeAnswer, JudgeModelClient, JudgeRequest } from './judge.ts';
import { checkJudgement, modelJudge } from './judge.ts';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from './load.ts';
import type { RuleResult } from './result.ts';
import { breach as breachOf, noBreach } from './result.ts';
import { activated, must, promo, ruleOf } from './test-support.ts';

const copyRule = ruleOf('UKGC-ADV-005') as never;
const termsRule = ruleOf('UKGC-BON-004') as never;
const pair = loadRuleset({
  regulatory: activated(['UKGC-BON-002', 'UKGC-BON-003']),
  categories: bundledCategoryMap(),
});
const exception = pair.byId('UKGC-BON-003') as never;
const bon002 = must(pair.byId('UKGC-BON-002'), 'UKGC-BON-002');

const RAW = 'Offer\nSpin like a superhero, kids love it!';
const p = promo([{}], { name: 'Offer', raw_text: RAW, terms_url: 'https://op.example/terms' });
const none = new Map<string, RuleResult>();

/** A judge that gives one answer and records what it was asked. */
function scripted(answer: Partial<JudgeAnswer> | (() => never)) {
  const asked: JudgeRequest[] = [];
  let built = 0;
  const factory = (): Judge => {
    built += 1;
    return {
      judge: (req) => {
        asked.push(req);
        if (typeof answer === 'function') return Promise.resolve(answer());
        return Promise.resolve({
          rule_id: req.rule.id,
          verdict: 'no_breach',
          reason: 'r',
          ...answer,
        });
      },
    };
  };
  return { factory, asked, built: () => built };
}

const outcome = (r: RuleResult) =>
  r.outcome === 'not_assessed' || r.outcome === 'not_applicable'
    ? `${r.outcome}:${r.reason}`
    : r.outcome;

describe('COPY_JUDGEMENT and TERMS_JUDGEMENT', () => {
  it('does not assess a judgement rule when no model is supplied', async () => {
    expect(outcome(await checkJudgement(copyRule, p, { prior: none }))).toBe(
      'not_assessed:no_model',
    );
  });

  it('hands the model one rule and the promotion copy', async () => {
    const j = scripted({
      verdict: 'breach',
      evidence: 'kids love it',
      reason: 'appeals to minors',
    });
    const r = await checkJudgement(copyRule, p, { judge: j.factory, prior: none });
    expect(r).toMatchObject({
      outcome: 'breach',
      evidence: 'kids love it',
      rule_id: 'UKGC-ADV-005',
    });
    expect(j.asked).toEqual([
      {
        rule: { id: 'UKGC-ADV-005', text: expect.any(String), document: 'CAP Code Section 16' },
        promotion_text: RAW,
      },
    ]);
  });

  it('maps no breach and cannot tell', async () => {
    const pass = scripted({ verdict: 'no_breach' });
    expect(outcome(await checkJudgement(copyRule, p, { judge: pass.factory, prior: none }))).toBe(
      'no_breach',
    );
    const unsure = scripted({ verdict: 'cannot_tell' });
    expect(outcome(await checkJudgement(copyRule, p, { judge: unsure.factory, prior: none }))).toBe(
      'not_assessed:model_cannot_tell',
    );
  });

  it.each([
    [
      'names another rule',
      { verdict: 'breach', rule_id: 'UKGC-ADV-001', evidence: 'kids love it' },
    ],
    ['quotes words not in the text', { verdict: 'breach', evidence: 'free beer' }],
    ['flags without quoting the text', { verdict: 'breach' }],
  ] as const)('rejects an answer that %s', async (_label, answer) => {
    const j = scripted(answer);
    expect(outcome(await checkJudgement(copyRule, p, { judge: j.factory, prior: none }))).toBe(
      'not_assessed:model_answer_invalid',
    );
  });

  it('does not assess when the judge fails', async () => {
    const j = scripted(() => {
      throw new Error('model down');
    });
    expect(outcome(await checkJudgement(copyRule, p, { judge: j.factory, prior: none }))).toBe(
      'not_assessed:model_answer_invalid',
    );
  });

  it('judges linked terms only when their text is available', async () => {
    const j = scripted({ verdict: 'breach', evidence: 'faster players get more' });
    expect(outcome(await checkJudgement(termsRule, p, { judge: j.factory, prior: none }))).toBe(
      'not_assessed:terms_text_unavailable',
    );
    const terms = () =>
      Promise.resolve({ reachable: true as const, public: true, text: 'Faster players get more.' });
    const r = await checkJudgement(termsRule, p, { judge: j.factory, terms, prior: none });
    expect(r).toMatchObject({ outcome: 'breach', evidence: 'faster players get more' });
    expect(j.asked[0]?.terms_text).toBe('Faster players get more.');
  });

  it('runs the BON-003 exception only after a BON-002 breach', async () => {
    const j = scripted({ verdict: 'no_breach' });
    const terms = () =>
      Promise.resolve({ reachable: true as const, public: true, text: 'Any game.' });
    expect(
      outcome(await checkJudgement(exception, p, { judge: j.factory, terms, prior: none })),
    ).toBe('not_applicable:exception_not_triggered');
    expect(
      outcome(
        await checkJudgement(exception, p, {
          judge: j.factory,
          terms,
          prior: new Map([['UKGC-BON-002', noBreach(bon002)]]),
        }),
      ),
    ).toBe('not_applicable:exception_not_triggered');
    expect(j.built()).toBe(0);
    const fired = new Map([['UKGC-BON-002', breachOf(bon002, 'two categories')]]);
    expect(
      outcome(await checkJudgement(exception, p, { judge: j.factory, terms, prior: fired })),
    ).toBe('no_breach');
    expect(j.built()).toBe(1);
  });
});

describe('modelJudge', () => {
  const request: JudgeRequest = {
    rule: {
      id: 'UKGC-ADV-005',
      text: 'Must not appeal to under-18s.',
      document: 'CAP Code Section 16',
    },
    promotion_text: RAW,
  };

  function client(reply: Awaited<ReturnType<JudgeModelClient['complete']>>) {
    const sent: Parameters<JudgeModelClient['complete']>[0][] = [];
    const c: JudgeModelClient = {
      complete: (req) => {
        sent.push(req);
        return Promise.resolve(reply);
      },
    };
    return { c, sent };
  }

  it('names a rule without a policy document by its id alone', async () => {
    const { c, sent } = client({
      ok: true,
      text: JSON.stringify({ rule_id: 'OWN-007', verdict: 'no_breach', reason: 'fine' }),
    });
    await modelJudge(c).judge({
      rule: { id: 'OWN-007', text: 'We never promise easy wins.' },
      promotion_text: RAW,
    });
    const user = sent[0]?.user ?? '';
    expect(user).toContain('Rule OWN-007:');
    expect(user).not.toContain('undefined');
    expect(user).not.toContain('()');
  });

  it('sends exactly one rule and no other rule id', async () => {
    const { c, sent } = client({
      ok: true,
      text: JSON.stringify({ rule_id: 'UKGC-ADV-005', verdict: 'no_breach', reason: 'fine' }),
    });
    await modelJudge(c).judge(request);
    const user = sent[0]?.user ?? '';
    expect(user.split('UKGC-ADV-005')).toHaveLength(2);
    expect(user).toContain('Must not appeal to under-18s.');
    const otherIds = bundledRegulatoryRules()
      .map((r) => (r as { id: string }).id)
      .filter((id) => id !== 'UKGC-ADV-005' && user.includes(id));
    expect(otherIds).toEqual([]);
    expect(sent[0]?.system).toMatch(/only the rule you are given/i);
  });

  it('returns the parsed answer', async () => {
    const answer = {
      rule_id: 'UKGC-ADV-005',
      verdict: 'breach',
      reason: 'r',
      evidence: 'kids love it',
    };
    const { c } = client({ ok: true, text: JSON.stringify(answer) });
    expect(await modelJudge(c).judge(request)).toEqual(answer);
  });

  it.each([
    ['a failed call', { ok: false as const, error: 'overloaded' }],
    ['malformed JSON', { ok: true as const, text: '{"rule_id": ' }],
    [
      'an unknown verdict',
      { ok: true as const, text: JSON.stringify({ rule_id: 'x', verdict: 'maybe', reason: 'r' }) },
    ],
  ])('throws on %s', async (_label, reply) => {
    await expect(modelJudge(client(reply).c).judge(request)).rejects.toThrow();
  });
});
