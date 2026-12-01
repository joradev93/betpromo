import { describe, expect, it } from 'vitest';
import { KIND_HELP, KIND_LABEL, KIND_PLACEHOLDER, RULE_KINDS } from './kinds.ts';

const TECHNICAL =
  /MAX_WAGERING|REQUIRED_FIELD|PROHIBITED_PHRASE|CONDITIONAL_FIELD|TERMS_REACHABLE|_|template|regex|field key/i;

describe('the kinds of own rule, in plain words', () => {
  it('names the terms link rule for what it checks: that a link is there (item 7)', () => {
    expect(KIND_LABEL.terms_reachable).toBe('Terms link must be present');
    expect(Object.values(KIND_LABEL).join(' ')).not.toContain('must work');
  });

  it('gives every kind its own placeholder (item 4)', () => {
    const placeholders = RULE_KINDS.map((k) => KIND_PLACEHOLDER[k]);
    expect(new Set(placeholders).size).toBe(RULE_KINDS.length);
    for (const p of placeholders) {
      expect(p.length).toBeGreaterThan(0);
      expect(p).not.toMatch(TECHNICAL);
    }
  });

  it('describes every kind: what it checks, one example, and when it is not checked (item 6)', () => {
    for (const kind of RULE_KINDS) {
      const help = KIND_HELP[kind];
      expect(help.checks.length, kind).toBeGreaterThan(0);
      expect(help.example, kind).toMatch(/^Example: /);
      expect(help.notChecked, kind).toMatch(/not checked/);
      expect(`${help.checks} ${help.example} ${help.notChecked}`, kind).not.toMatch(TECHNICAL);
    }
  });

  it('says that a terms link which is there is not opened, so it is never a pass', () => {
    expect(KIND_HELP.terms_reachable.notChecked).toMatch(/not opened/);
  });
});
