import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './button.tsx';

/** Design brief §7 "Buttons" and "Skeletons" (a spinner only inside a submitting button). */
describe('Button', () => {
  it('primary: accent background, black text, small radius', () => {
    const html = renderToStaticMarkup(<Button>Save</Button>);
    expect(html).toMatch(/bg-accent/);
    expect(html).toMatch(/text-on-accent/);
    expect(html).toMatch(/rounded-sm/);
  });

  it('destructive: danger border and text on a transparent background', () => {
    const html = renderToStaticMarkup(<Button variant="destructive">Remove</Button>);
    expect(html).toMatch(/border-danger\/40/);
    expect(html).toMatch(/text-danger/);
    expect(html).toMatch(/bg-transparent/);
    expect(html).not.toMatch(/bg-accent/);
  });

  it.each([
    ['md', 'h-8'],
    ['sm', 'h-7'],
    ['xs', 'h-6'],
  ] as const)('size %s is %s', (size, height) => {
    expect(renderToStaticMarkup(<Button size={size}>Go</Button>)).toMatch(new RegExp(height));
  });

  it('submitting: shows the spinner, is disabled and busy', () => {
    const html = renderToStaticMarkup(<Button submitting>Save</Button>);
    expect(html).toMatch(/data-spinner/);
    expect(html).toMatch(/disabled=""/);
    expect(html).toMatch(/aria-busy="true"/);
  });

  it('not submitting: no spinner', () => {
    expect(renderToStaticMarkup(<Button>Save</Button>)).not.toMatch(/data-spinner/);
  });

  it('asChild renders the child element with the button styling and does not throw', () => {
    const html = renderToStaticMarkup(
      <Button asChild variant="secondary">
        <a href="/compare">Compare</a>
      </Button>,
    );
    expect(html).toMatch(/^<a[^>]*href="\/compare"/);
    expect(html).toMatch(/border-default/);
    expect(html).toContain('>Compare</a>');
  });
});
