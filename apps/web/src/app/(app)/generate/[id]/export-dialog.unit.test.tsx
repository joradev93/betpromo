/**
 * Export (decision 33), at the markup: a "soon" option is reachable by keyboard and says it is
 * not available; the copy result is announced.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../actions.ts', () => ({ recordDemandAction: vi.fn() }));
const { CopyStatus, SoonOption } = await import('./export-dialog.tsx');

describe('export options', () => {
  it('a soon option takes focus, is marked disabled and is named "coming soon"', () => {
    const html = renderToStaticMarkup(
      <SoonOption
        option="jira"
        icon={null}
        title="Open Jira ticket"
        text="t"
        onDemand={() => {}}
      />,
    );
    const row = /<div[^>]*data-export-option="jira"[^>]*>/.exec(html)?.[0] ?? '';
    expect(row).toContain('role="button"');
    expect(row).toContain('tabindex="0"');
    expect(row).toContain('aria-disabled="true"');
    expect(row).toContain('aria-label="Open Jira ticket, coming soon"');
    // Still at 40% with the badge.
    expect(html).toContain('data-honesty="soon"');
  });

  it('the copy result is in a status region', () => {
    const html = renderToStaticMarkup(<CopyStatus text="Copied." />);
    expect(html).toMatch(/<span[^>]*role="status"[^>]*>Copied\.<\/span>/);
  });
});
