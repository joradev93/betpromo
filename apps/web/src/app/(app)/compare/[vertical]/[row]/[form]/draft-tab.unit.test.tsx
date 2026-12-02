/** The line's draft tab without a draft (S10h spec §7.1). */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DISCUSS_FIRST, GENERATE } from './copy.ts';
import { NoDraft } from './draft-tab.tsx';

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('NoDraft', () => {
  it('on a gap line offers Generate, and says the chat can create one', () => {
    const shown = text(
      renderToStaticMarkup(<NoDraft gap onGenerate={() => undefined} pending={false} />),
    );
    expect(shown).toContain(GENERATE);
    expect(shown).toContain(DISCUSS_FIRST);
  });

  it('on a line you cover has no Generate, only the chat', () => {
    const shown = text(
      renderToStaticMarkup(<NoDraft gap={false} onGenerate={() => undefined} pending={false} />),
    );
    expect(shown).not.toContain(GENERATE);
    expect(shown).toContain(DISCUSS_FIRST);
  });
});

describe('a failed Generate says why (final review)', () => {
  it('shows the message as an alert', () => {
    const html = renderToStaticMarkup(
      <NoDraft
        gap
        onGenerate={() => undefined}
        pending={false}
        error="This line already has a draft."
      />,
    );
    expect(html).toMatch(/role="alert"[^>]*>This line already has a draft\.</);
  });
});
