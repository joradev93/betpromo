import { describe, expect, it } from 'vitest';
import { colourRoleOffences } from './ui-colour-roles.ts';
import { uiSources } from './ui-source.ts';

/**
 * Colour utilities use theme colours in their role (design brief §5): surfaces as backgrounds,
 * text colours as text, border colours as borders. A class built from a name the theme does not
 * have (shadcn's `bg-popover`, `text-muted-foreground`, `border-input`, `ring-ring`) produces no
 * CSS and fails silently, and a token in the wrong role (`bg-primary`, a near-white text colour as
 * a background) looks wrong without any error. Later `shadcn add` runs must map these by hand.
 */
describe('colour role detector (not vacuous)', () => {
  it.each([
    'bg-primary',
    'bg-default',
    'text-surface',
    'border-primary',
    'bg-popover',
    'text-muted-foreground',
    'border-input',
    'ring-ring',
    'bg-background',
    'text-destructive',
    'hover:bg-secondary/80',
    'data-[selected=true]:text-accent-foreground',
    'text-accent',
    'hover:text-accent',
    'focus-visible:outline-accent',
    'peer-focus-visible:outline-accent',
    'bg-accent-text',
  ])('flags %s', (cls) => {
    expect(colourRoleOffences('x.tsx', `<p className="${cls}" />`)).not.toEqual([]);
  });

  it.each([
    'text-sm',
    'text-small',
    'text-[10px]',
    'text-xs',
    'text-left',
    'text-ellipsis',
    'border-l-2',
    'border-b-subtle',
    'border-l-warning',
    'border-danger/40',
    'bg-success/12',
    'text-vertical-casino',
    'bg-vertical-live-casino/12',
    'outline-hidden',
    'bg-transparent',
    'border-transparent',
    'text-on-accent',
    'bg-backdrop',
    'bg-disabled',
    'hover:bg-elevated',
    'focus-within:border-strong',
    'placeholder:text-tertiary',
    'bg-canvas',
    'text-accent-text',
    'focus-visible:outline-focus',
    'hover:text-accent-text',
    'bg-accent-strong',
    'hover:bg-accent-strong/90',
    'bg-accent',
    'border-accent',
  ])('allows %s', (cls) => {
    expect(colourRoleOffences('x.tsx', `<p className="${cls}" />`)).toEqual([]);
  });
});

describe('apps/web colour roles', () => {
  it('every colour utility names a theme colour in its role', () => {
    const offences = uiSources()
      .filter((s) => /\.tsx?$/.test(s.path))
      .flatMap((s) => colourRoleOffences(s.path, s.text));
    expect(offences).toEqual([]);
  });
});
