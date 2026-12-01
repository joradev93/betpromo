import type { Flag } from '@betpromo/compliance';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FlagCard } from './flag-card.tsx';

const FLAG: Flag = {
  rule_id: 'OWN-007',
  jurisdiction: 'internal',
  template: 'MAX_WAGERING',
  severity: 'hard',
  text: 'We never exceed 35x wagering.',
  citation: { document: 'Acme promotional policy v3', url: 'https://acme.example/policy' },
  outcome: 'breach',
  detail: 'Wagering of 40x exceeds the 35x limit.',
};

/** A flag of an own rule with no policy document, as a result of such a rule carries it. */
const NO_DOCUMENT = {
  ...FLAG,
  citation: { verified_by: 'owner@acme.example', verified_on: '2026-12-01' },
} as unknown as Flag;

/** The text a reader sees: the markup without its tags. */
const text = (html: string): string => html.replace(/<[^>]*>/g, '');

describe('FlagCard: the citation (design 2026-12-01 backlog, item 5)', () => {
  it('links the policy document when the rule has one', () => {
    const html = renderToStaticMarkup(<FlagCard flag={FLAG} />);
    expect(html).toContain('OWN-007');
    expect(html).toMatch(
      /<a href="https:\/\/acme\.example\/policy"[^>]*>Acme promotional policy v3/,
    );
  });

  it('names an own rule with no document by who saved it and when, with no link', () => {
    const html = renderToStaticMarkup(<FlagCard flag={NO_DOCUMENT} />);
    expect(text(html)).toContain('OWN-007 · saved by owner@acme.example on 1 Dec 2026');
    expect(html).not.toContain('href');
    expect(html).not.toContain('undefined');
  });

  it('shows the rule id and "Your rule" once each', () => {
    const shown = text(renderToStaticMarkup(<FlagCard flag={NO_DOCUMENT} />));
    expect(shown.match(/OWN-007/g)).toHaveLength(1);
    expect(shown.match(/Your rule/g)).toHaveLength(1);
  });

  it('leaves no dangling separator when there is nothing to cite', () => {
    const bare = { ...NO_DOCUMENT, citation: {} } as unknown as Flag;
    expect(text(renderToStaticMarkup(<FlagCard flag={bare} />))).not.toMatch(/·\s*$/);
  });

  it('keeps the date the rule came into force', () => {
    const html = renderToStaticMarkup(
      <FlagCard flag={{ ...FLAG, citation: { ...FLAG.citation, effective_from: '2026-01-01' } }} />,
    );
    expect(html).toContain('in force 2026-01-01');
  });
});

describe('FlagCard: safe in the browser', () => {
  it('loads no value from the compliance package (it is rendered under client components)', () => {
    const source = readFileSync(new URL('./flag-card.tsx', import.meta.url), 'utf8');
    expect(source).not.toMatch(/^import \{[^}]*\} from '@betpromo\/compliance'/m);
  });
});
