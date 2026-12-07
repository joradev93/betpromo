import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { KpiValues } from './kpi-strip.tsx';
import { KpiStrip } from './kpi-strip.tsx';

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The visible value of one KPI slot (its <dd>), without the label: "Changes 7d" has a digit. */
function slotValue(html: string, slot: string): string {
  const start = html.indexOf(`data-kpi="${slot}"`);
  if (start < 0) throw new Error(`no slot ${slot}`);
  const value = /<dd[^>]*>([\s\S]*?)<\/dd>/.exec(html.slice(start));
  if (value?.[1] === undefined) throw new Error(`slot ${slot} has no value`);
  return text(value[1]);
}

const base: KpiValues & { complianceReview: boolean } = {
  ownPromotions: 10,
  tracked: 35,
  trackedBy: [
    { domain: 'leo.example', count: 20 },
    { domain: 'bet.example', count: 15 },
  ],
  gaps: 4,
  ownUnplaced: 0,
  flags: 2,
  notAssessed: 0,
  hasJurisdictions: true,
  changes: { value: 7, withHistory: 3, total: 3 },
  complianceReview: true,
};

describe('KpiStrip', () => {
  it('shows the five KPIs in the order of spec stage 09', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} />);
    const order = [...html.matchAll(/data-kpi="([a-z]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['promos', 'tracked', 'gaps', 'flags', 'changes']);
    expect(text(html)).toMatch(/Your promos.*Tracked.*Your gaps.*Flags.*Changes 7d/);
    expect(slotValue(html, 'promos')).toBe('10');
    expect(slotValue(html, 'tracked')).toBe('35 leo.example 20 bet.example 15');
    expect(slotValue(html, 'gaps')).toBe('4');
    expect(slotValue(html, 'flags')).toBe('2');
  });

  it('has no Flags card while the compliance review is switched off: four KPIs', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} complianceReview={false} />);
    const order = [...html.matchAll(/data-kpi="([a-z]+)"/g)].map((m) => m[1]);
    expect(order).toEqual(['promos', 'tracked', 'gaps', 'changes']);
    expect(html).toContain('grid-cols-4');
    expect(text(html)).not.toContain('Flags');
    expect(slotValue(html, 'promos')).toBe('10');
  });

  it('gives every KPI a 44px teal icon tile (light theme), decorative only', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} />);
    const tiles = [
      ...html.matchAll(
        /<span[^>]*class="[^"]*size-11[^"]*rounded-icon[^"]*bg-accent\b[^"]*"[^>]*>/g,
      ),
    ];
    // Your gaps has a red tile while there is a gap: base has 4.
    expect(tiles).toHaveLength(4);
    for (const t of tiles) expect(t[0]).toContain('aria-hidden="true"');
  });

  it('renders Changes 7d with no history as an em-dash and "first scan", never a digit', () => {
    const html = renderToStaticMarkup(
      <KpiStrip {...base} changes={{ withHistory: 0, total: 3 }} />,
    );
    const changes = slotValue(html, 'changes');
    expect(changes).toContain('—');
    expect(changes).toContain('first scan');
    expect(changes).not.toMatch(/\d/);
    expect(html).toContain('data-honesty="historic-value"');
  });

  it('counts Changes 7d over the competitors with history and says how many', () => {
    const html = renderToStaticMarkup(
      <KpiStrip {...base} changes={{ value: 7, withHistory: 2, total: 3 }} />,
    );
    const changes = slotValue(html, 'changes');
    expect(changes).toContain('7');
    expect(changes).toContain('2 of 3 competitors');
    expect(changes).not.toContain('—');
  });

  it('has no caption on Changes 7d when every competitor has history', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} />);
    expect(slotValue(html, 'changes')).toBe('7');
  });

  it('shows Changes 7d as a computed zero when competitors with history changed nothing', () => {
    const html = renderToStaticMarkup(
      <KpiStrip {...base} changes={{ value: 0, withHistory: 3, total: 3 }} />,
    );
    expect(slotValue(html, 'changes')).toBe('0');
  });

  it('shows an empty state in Your gaps when there are no own promotions, not a number', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} ownPromotions={0} gaps={undefined} />);
    const gaps = slotValue(html, 'gaps');
    expect(gaps).toBe('Add your promotions to see gaps');
    expect(gaps).not.toMatch(/\d/);
    // "Your promos" works on day one: zero own promotions is a fact, not missing history.
    expect(slotValue(html, 'promos')).toBe('0');
  });

  it('notes under Flags how many own promotions were not assessed (CLAUDE.md rule 7)', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} flags={0} notAssessed={3} />);
    const flags = slotValue(html, 'flags');
    expect(flags).toBe('0 3 not assessed');
    const slot = html.slice(html.indexOf('data-kpi="flags"'), html.indexOf('data-kpi="changes"'));
    expect(slot).toContain('data-honesty="not-assessed"');
  });

  it('says nothing was assessed when no licence jurisdiction is set', () => {
    const html = renderToStaticMarkup(
      <KpiStrip {...base} flags={0} notAssessed={2} hasJurisdictions={false} />,
    );
    expect(slotValue(html, 'flags')).toBe('0 Not assessed — no licence jurisdictions set');
  });

  it('has no note under Flags when everything was assessed', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} />);
    expect(slotValue(html, 'flags')).toBe('2');
    expect(html).not.toContain('data-honesty="not-assessed"');
  });

  it('captions Your gaps with how many of your promotions could not be placed', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} gaps={1} ownUnplaced={3} />);
    expect(slotValue(html, 'gaps')).toBe('1 3 of your promotions not placed');
    const one = renderToStaticMarkup(<KpiStrip {...base} gaps={0} ownUnplaced={1} />);
    expect(slotValue(one, 'gaps')).toBe('0 1 of your promotions not placed');
  });

  it('has no caption on Your gaps when every own promotion was placed', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} ownUnplaced={0} />);
    expect(slotValue(html, 'gaps')).toBe('4');
  });

  it('shows "No promotions to check" in Flags when there are no own promotions, not a number', () => {
    const html = renderToStaticMarkup(
      <KpiStrip {...base} ownPromotions={0} gaps={undefined} flags={0} notAssessed={0} />,
    );
    const flags = slotValue(html, 'flags');
    expect(flags).toBe('No promotions to check');
    expect(flags).not.toMatch(/\d/);
  });

  it('lists each competitor under Tracked with its promotion count', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} />);
    const slot = html.slice(html.indexOf('data-kpi="tracked"'), html.indexOf('data-kpi="gaps"'));
    expect(slot).toContain('data-tracked-competitor="leo.example"');
    expect(slot).toContain('data-tracked-competitor="bet.example"');
  });

  it('shows a dash, never a zero, for a competitor that was not scanned yet', () => {
    const html = renderToStaticMarkup(
      <KpiStrip
        {...base}
        tracked={20}
        trackedBy={[{ domain: 'leo.example', count: 20 }, { domain: 'new.example' }]}
      />,
    );
    expect(slotValue(html, 'tracked')).toBe('20 leo.example 20 new.example — not scanned');
  });

  it('marks Your gaps as an alert while there is at least one gap', () => {
    const html = renderToStaticMarkup(<KpiStrip {...base} gaps={3} />);
    const card = /<div[^>]*data-kpi="gaps"[^>]*>/.exec(html)?.[0] ?? '';
    expect(card).toContain('data-tone="alert"');
    expect(card).toContain('bg-danger-subtle');
    const slot = html.slice(html.indexOf('data-kpi="gaps"'), html.indexOf('data-kpi="flags"'));
    expect(slot).toContain('bg-danger');
    expect(slot).not.toMatch(/rounded-icon[^"]*bg-accent\b/);
  });

  it('keeps Your gaps neutral with no gaps or no own promotions', () => {
    for (const gaps of [0, undefined]) {
      const html = renderToStaticMarkup(<KpiStrip {...base} gaps={gaps} />);
      const card = /<div[^>]*data-kpi="gaps"[^>]*>/.exec(html)?.[0] ?? '';
      expect(card).not.toContain('data-tone="alert"');
      expect(card).not.toContain('bg-danger-subtle');
    }
  });
});
