import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HistoricValue } from './historic-value.tsx';

/** Visible text of static markup: tags removed. */
const text = (html: string): string => html.replace(/<[^>]+>/g, '');

/** Design brief §7a "Em-dash rule (37)": never a zero where history is missing. */
describe('HistoricValue', () => {
  it('no history: an em-dash in text-tertiary (readable, AA) with a 9–10px tertiary caption, and no digit', () => {
    const html = renderToStaticMarkup(
      <HistoricValue value={{ kind: 'none', reason: 'first scan' }} />,
    );
    expect(text(html)).toContain('—');
    expect(text(html)).toContain('first scan');
    expect(html).toMatch(/<span class="text-tertiary">—<\/span>/);
    expect(html).toMatch(/text-\[10px\][^"]*text-tertiary|text-tertiary[^"]*text-\[10px\]/);
    expect(text(html)).not.toMatch(/\d/);
  });

  it('with history: the value', () => {
    const html = renderToStaticMarkup(<HistoricValue value={{ kind: 'value', value: 12 }} />);
    expect(text(html)).toBe('12');
  });

  it('with history whose value is zero: zero is true now, so it shows 0 and no dash', () => {
    const html = renderToStaticMarkup(<HistoricValue value={{ kind: 'value', value: 0 }} />);
    expect(text(html)).toBe('0');
    expect(text(html)).not.toContain('—');
  });

  it('formats a value with the given formatter', () => {
    const html = renderToStaticMarkup(
      <HistoricValue value={{ kind: 'value', value: 7 }} format={(n) => `+${n}`} />,
    );
    expect(text(html)).toBe('+7');
  });

  it('cannot take a bare number: the type forces the caller to say whether history exists', () => {
    // @ts-expect-error — a bare number would let a missing history render as a zero.
    const html = renderToStaticMarkup(<HistoricValue value={0} />);
    expect(html).toBeDefined();
  });
});
