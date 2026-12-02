import Link from 'next/link';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './button.tsx';

/** Design brief §7 "Buttons" and "Skeletons" (a spinner only inside a submitting button). */
describe('Button', () => {
  it('primary: strong teal fill, white bold uppercase label, small radius (light theme)', () => {
    const html = renderToStaticMarkup(<Button>Save</Button>);
    expect(html).toMatch(/bg-accent-strong/);
    expect(html).toMatch(/text-on-accent/);
    expect(html).toMatch(/font-bold/);
    expect(html).toMatch(/uppercase/);
    expect(html).toMatch(/rounded-sm/);
  });

  it('primary at every size keeps the white label (text-small is a size, not a colour)', () => {
    for (const size of ['md', 'sm', 'xs'] as const) {
      const html = renderToStaticMarkup(<Button size={size}>Save</Button>);
      expect(html).toMatch(/text-on-accent/);
    }
    const sm = renderToStaticMarkup(<Button size="sm">Save</Button>);
    expect(sm).toMatch(/text-small/);
    expect(sm).not.toMatch(/\btext-xs\b/);
  });

  it('secondary: white with a teal border and teal text', () => {
    const html = renderToStaticMarkup(<Button variant="secondary">Edit</Button>);
    expect(html).toMatch(/border-accent\b/);
    expect(html).toMatch(/text-accent-text/);
    expect(html).toMatch(/bg-surface/);
  });

  it('destructive: danger border and text on a transparent background', () => {
    const html = renderToStaticMarkup(<Button variant="destructive">Remove</Button>);
    expect(html).toMatch(/border-danger\/40/);
    expect(html).toMatch(/text-danger/);
    expect(html).toMatch(/bg-transparent/);
    expect(html).not.toMatch(/bg-accent/);
  });

  it.each([
    ['md', 'h-9'],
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
        <Link href="/compare">Compare</Link>
      </Button>,
    );
    expect(html).toMatch(/^<a[^>]*href="\/compare"/);
    expect(html).toMatch(/border-accent\b/);
    expect(html).toContain('>Compare</a>');
  });
});
