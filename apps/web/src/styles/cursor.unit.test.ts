import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Every button and link shows the pointer cursor (owner request, 2026-11-30). Tailwind v4's
 * preflight leaves buttons with the default arrow, so the base layer sets it once for every
 * clickable element; a disabled control shows "not allowed" instead.
 */
const globals = readFileSync(new URL('./globals.css', import.meta.url), 'utf8');
const base = (/@layer base\s*{([\s\S]*?)\n}/.exec(globals)?.[1] ?? '').replace(/'/g, '"');

const ruleFor = (selector: string): string => {
  const m = new RegExp(`([^{}]*${selector.replace(/[[\]()]/g, '\\$&')}[^{}]*){([^}]*)}`).exec(base);
  return m?.[2] ?? '';
};

describe('pointer cursor', () => {
  it.each(['button', 'a[href]', '[role="button"]', 'summary', 'label[for]', 'select'])(
    '%s gets cursor: pointer',
    (selector) => {
      expect(ruleFor(selector)).toMatch(/cursor:\s*pointer/);
    },
  );

  it('a disabled control gets cursor: not-allowed', () => {
    expect(ruleFor(':disabled')).toMatch(/cursor:\s*not-allowed/);
    expect(ruleFor('[aria-disabled="true"]')).toMatch(/cursor:\s*not-allowed/);
  });
});
