/** The counter-offer stance on Settings (S10h spec §7.5). */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { STANCE_HINT } from '../generate/copy.ts';
import { StanceForm } from './stance-form.tsx';

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('StanceForm', () => {
  it('offers both stances with the saved one chosen and its hint shown', () => {
    const html = renderToStaticMarkup(<StanceForm saved="aggressive" />);
    expect(text(html)).toContain('Conservative');
    expect(text(html)).toContain('Aggressive');
    const input = (v: string) => html.match(new RegExp(`<input[^>]*value="${v}"[^>]*>`))?.[0] ?? '';
    expect(input('aggressive')).toContain('checked');
    expect(input('conservative')).not.toContain('checked');
    expect(text(html)).toContain(STANCE_HINT.aggressive.slice(0, 40));
  });
});
