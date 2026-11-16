import { describe, expect, it } from 'vitest';
import { TEMPLATE_FILTERS, renderTemplate, templateProblem } from './template.ts';

describe('URL templates', () => {
  it('has exactly the three filters of decision D5', () => {
    expect(TEMPLATE_FILTERS).toEqual(['last_segment', 'lower', 'encode']);
  });

  it('renders the adjarabet item page from a list route (S02 item URL)', () => {
    expect(
      renderTemplate(
        'https://promos.www.adjarabet.am/{route|last_segment|lower}/?lang=en&device=desktop',
        { route: '/Promo/bigleague' },
      ),
    ).toBe('https://promos.www.adjarabet.am/bigleague/?lang=en&device=desktop');
  });

  it('reads dot paths and numbers', () => {
    expect(renderTemplate('/x/{data.id}', { data: { id: 7 } })).toBe('/x/7');
  });

  it('gives undefined, never an empty or zero URL, when a value is missing or empty', () => {
    expect(renderTemplate('{Url}', { Url: '' })).toBeUndefined();
    expect(renderTemplate('{Url}', { Url: '   ' })).toBeUndefined();
    expect(renderTemplate('/x/{id}', {})).toBeUndefined();
    expect(renderTemplate('/x/{id}', { id: null })).toBeUndefined();
    expect(renderTemplate('/x/{id}', { id: { nested: 1 } })).toBeUndefined();
  });

  it('encodes a value only when asked', () => {
    expect(renderTemplate('/s/{q|encode}', { q: 'a b/ü' })).toBe('/s/a%20b%2F%C3%BC');
    expect(renderTemplate('/s/{q}', { q: 'a b' })).toBe('/s/a b');
  });

  it('takes the last non-empty path segment', () => {
    expect(
      renderTemplate('{r|last_segment}', {
        r: 'https://sports.adjarabet.am/hy/Promo/turbo-start/',
      }),
    ).toBe('turbo-start');
  });

  it('names what is wrong with a malformed template', () => {
    expect(templateProblem('a/{x|nope}')).toMatch(/filter "nope"/);
    expect(templateProblem('a/{x')).toMatch(/brace/);
    expect(templateProblem('a/x}')).toMatch(/brace/);
    expect(templateProblem('a/{}')).toMatch(/empty/);
    expect(templateProblem('a/{x|lower}')).toBeUndefined();
  });
});
