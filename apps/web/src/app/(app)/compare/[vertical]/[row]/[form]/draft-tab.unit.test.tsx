/** The line's draft tab without a draft (S10h spec §7.1). */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DISCUSS_FIRST, GENERATE } from './copy.ts';
import type { LineDraftScreen } from './actions.ts';
import { DraftTab, NoDraft } from './draft-tab.tsx';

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

describe('the draft tab (S10i step 3)', () => {
  it('shows the money line on the draft card; trying values is in the calculator', () => {
    const answer = (value: string) => ({ value, evidence: value });
    const draft = {
      id: 'd1',
      origin: {
        kind: 'chat',
        vertical: 'casino',
        row: 'signup_reward',
        form: 'bonus',
        covered_by: 1,
      },
      promotion: {
        name: 'Draft',
        raw_text: 'Draft',
        currency: 'AMD',
        verticals: ['casino'],
        components: [
          {
            vertical: 'casino',
            logic: {
              attaches_to: answer('registration'),
              earned_when: answer('any_result'),
              effect: answer('reward'),
              reward_form: answer('bonus'),
            },
            reward_amount: 5000,
          },
        ],
      },
      reasons: [],
      report: undefined,
    } as unknown as LineDraftScreen;
    const html = renderToStaticMarkup(
      <DraftTab draft={draft} highlight={undefined} jurisdictions={[]} />,
    );
    expect(html).toContain('data-testid="money-summary"');
    expect(html).not.toContain('data-testid="what-if"');
  });
});
