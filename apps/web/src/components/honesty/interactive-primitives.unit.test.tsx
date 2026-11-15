import { Dialog } from 'radix-ui';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DestructiveConfirmBody } from './destructive-confirm.tsx';
import { ProvisionalMatch } from './provisional-match.tsx';

/** Visible text of static markup: tags removed, the entities React escapes decoded. */
const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const noop = (): void => undefined;

/** Design brief §7a "Provisional results are labelled (40)". */
describe('ProvisionalMatch', () => {
  it('undecided: "Same, changed", marked provisional, with Confirm and Reject inline', () => {
    const html = renderToStaticMarkup(
      <ProvisionalMatch onConfirm={noop} onReject={noop}>
        Welcome package changed
      </ProvisionalMatch>,
    );
    expect(text(html)).toContain('Same, changed');
    expect(text(html)).toContain('Provisional');
    expect(text(html)).toContain('Welcome package changed');
    expect(html).toMatch(/<button[^>]*>Confirm<\/button>/);
    expect(html).toMatch(/<button[^>]*>Reject<\/button>/);
  });

  it('ties Confirm and Reject to the item they answer, for screen readers', () => {
    const html = renderToStaticMarkup(
      <ProvisionalMatch onConfirm={noop} onReject={noop}>
        Welcome package changed
      </ProvisionalMatch>,
    );
    const id = /<span[^>]*id="([^"]+)"[^>]*>Welcome package changed<\/span>/.exec(html)?.[1];
    expect(id).toBeDefined();
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    for (const b of buttons) expect(b).toContain(`aria-describedby="${id ?? ''}"`);
  });

  it('rejected: no longer claims "Same, changed" — the user said they are not the same', () => {
    const html = renderToStaticMarkup(
      <ProvisionalMatch decision="rejected" onConfirm={noop} onReject={noop}>
        Welcome package changed
      </ProvisionalMatch>,
    );
    expect(text(html)).not.toContain('Same, changed');
    expect(text(html)).toContain('Not the same promotion');
  });

  it.each([
    ['confirmed', 'Confirmed'],
    ['rejected', 'Rejected'],
  ] as const)('%s: shows "%s" and is no longer provisional', (decision, label) => {
    const html = renderToStaticMarkup(
      <ProvisionalMatch decision={decision} onConfirm={noop} onReject={noop}>
        Welcome package changed
      </ProvisionalMatch>,
    );
    expect(text(html)).toContain(label);
    expect(text(html)).not.toContain('Provisional');
    expect(html).not.toMatch(/<button/);
  });
});

/** Design brief §7a "Destructive actions state what is destroyed (25)"; spec stage 04 example. */
describe('DestructiveConfirm', () => {
  const html = renderToStaticMarkup(
    <Dialog.Root open>
      <DestructiveConfirmBody
        title="Remove casumo.com?"
        description="This permanently deletes everything collected for this competitor."
        counts={[
          { label: 'Promotions tracked', value: '11' },
          { label: 'Changes recorded', value: '23' },
          { label: 'History since', value: '14 Jun' },
        ]}
        confirmLabel="Remove"
        onCancel={noop}
        onConfirm={noop}
      />
    </Dialog.Root>,
  );

  it('names exactly what is destroyed and that it cannot be undone', () => {
    for (const s of [
      'Remove casumo.com?',
      'This permanently deletes everything collected for this competitor.',
      'Promotions tracked',
      '11',
      'Changes recorded',
      '23',
      'History since',
      '14 Jun',
      "It can't be undone.",
    ]) {
      expect(text(html)).toContain(s);
    }
  });

  it('styles confirm as destructive and gives the initial focus to Cancel', () => {
    expect(html).toMatch(/<button[^>]*border-danger\/40[^>]*>Remove<\/button>/);
    expect(html).toMatch(/<button[^>]*data-initial-focus=""[^>]*>Cancel<\/button>/);
    expect(html).not.toMatch(/<button[^>]*data-initial-focus=""[^>]*>Remove<\/button>/);
  });
});
