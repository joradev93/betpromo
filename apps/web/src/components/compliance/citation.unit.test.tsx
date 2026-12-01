import { INTERNAL } from '@betpromo/compliance';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CitedRule } from './citation.tsx';
import { OWN_JURISDICTION, RuleCitation, ownRuleLine } from './citation.tsx';

/**
 * Where a flag shows its rule (design 2026-12-01 backlog, item 5): the policy document and its
 * link when the rule has one; otherwise the operator's own rule is its own citation, named with
 * who saved it and when. Never an empty link and never "undefined".
 */
const WITH_DOCUMENT: CitedRule = {
  rule_id: 'OWN-007',
  jurisdiction: 'internal',
  citation: { document: 'Acme promotional policy v3', url: 'https://acme.example/policy' },
};

const NO_DOCUMENT: CitedRule = {
  rule_id: 'OWN-007',
  jurisdiction: 'internal',
  citation: { verified_by: 'owner@acme.example', verified_on: '2026-12-01' },
};

const html = (rule: CitedRule): string => renderToStaticMarkup(<RuleCitation rule={rule} />);

describe('RuleCitation', () => {
  it('knows own rules by the same jurisdiction as the compliance package', () => {
    expect(OWN_JURISDICTION).toBe(INTERNAL);
  });

  it('links the document by its name when the rule has both', () => {
    const out = html(WITH_DOCUMENT);
    expect(out).toMatch(
      /<a href="https:\/\/acme\.example\/policy"[^>]*target="_blank"[^>]*>Acme promotional policy v3<\/a>/,
    );
  });

  it('shows a document without a link as plain text', () => {
    const out = html({ ...WITH_DOCUMENT, citation: { document: 'Acme promotional policy v3' } });
    expect(out).toContain('Acme promotional policy v3');
    expect(out).not.toContain('href');
  });

  it('names an own rule with no document by its id, who saved it and when, with no link', () => {
    const out = html(NO_DOCUMENT);
    expect(out).toContain('Your rule OWN-007, saved by owner@acme.example on 1 Dec 2026');
    expect(out).not.toContain('href');
    expect(out).not.toContain('undefined');
  });

  it('leaves out who or when when the result does not carry them', () => {
    expect(ownRuleLine({ ...NO_DOCUMENT, citation: {} })).toBe('Your rule OWN-007');
    expect(ownRuleLine({ ...NO_DOCUMENT, citation: { verified_on: '2026-12-01' } })).toBe(
      'Your rule OWN-007, saved on 1 Dec 2026',
    );
    expect(ownRuleLine({ ...NO_DOCUMENT, citation: { verified_by: 'owner@acme.example' } })).toBe(
      'Your rule OWN-007, saved by owner@acme.example',
    );
  });

  it('treats a document or link stored as undefined or empty as absent', () => {
    const out = html({
      ...NO_DOCUMENT,
      citation: { ...NO_DOCUMENT.citation, document: '', url: undefined } as CitedRule['citation'],
    });
    expect(out).toContain('Your rule OWN-007, saved by owner@acme.example on 1 Dec 2026');
    expect(out).not.toContain('href');
    expect(out).not.toContain('undefined');
  });

  it('keeps a link given without a document name, under a plain label', () => {
    const out = html({
      ...NO_DOCUMENT,
      citation: { ...NO_DOCUMENT.citation, url: 'https://acme.example/policy' },
    });
    expect(out).toContain('Your rule OWN-007, saved by owner@acme.example on 1 Dec 2026');
    expect(out).toMatch(/<a href="https:\/\/acme\.example\/policy"[^>]*>Policy link<\/a>/);
  });

  it('leaves out the id and "Your rule" where the caller already shows both', () => {
    const out = renderToStaticMarkup(<RuleCitation rule={NO_DOCUMENT} idShown />);
    expect(out).toContain('saved by owner@acme.example on 1 Dec 2026');
    expect(out).not.toContain('OWN-007');
    expect(out).not.toContain('Your rule');
  });

  it('shows its prefix only when there is something to show', () => {
    const empty = { ...NO_DOCUMENT, citation: {} };
    expect(renderToStaticMarkup(<RuleCitation rule={empty} idShown prefix=" · " />)).toBe('');
    expect(renderToStaticMarkup(<RuleCitation rule={WITH_DOCUMENT} prefix=" · " />)).toMatch(
      /^ · <span/,
    );
  });

  it('never calls a regulator rule "your rule", even if its document were missing', () => {
    const out = html({ rule_id: 'UKGC-BON-001', jurisdiction: 'UKGC', citation: {} });
    expect(out).not.toContain('Your rule');
    expect(out).not.toContain('undefined');
  });

  it('never links an address that is not a web address', () => {
    const out = html({
      ...WITH_DOCUMENT,
      citation: { document: 'Policy', url: 'javascript:alert(1)' },
    });
    expect(out).toContain('Policy');
    expect(out).not.toContain('href');
  });
});
