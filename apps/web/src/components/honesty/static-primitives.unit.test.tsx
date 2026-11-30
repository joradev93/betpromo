import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AbsentVertical } from './absent-vertical.tsx';
import { NotAssessedNote, NotAssessedRow } from './not-assessed-row.tsx';
import { SoonBadge } from './soon-badge.tsx';

const text = (html: string): string => html.replace(/<[^>]+>/g, '');

/** Design brief §7a "Not assessed ≠ passed (30)". */
describe('NotAssessedRow', () => {
  const html = renderToStaticMarkup(
    <NotAssessedRow subject="Curaçao" reason="rules not yet covered" />,
  );

  it('says "Not assessed" explicitly, with the subject and the reason', () => {
    expect(text(html)).toContain('Not assessed');
    expect(text(html)).toContain('Curaçao');
    expect(text(html)).toContain('rules not yet covered');
  });

  it('says "Not assessed" once, also to screen readers (the dot is decorative here)', () => {
    expect(html.match(/Not assessed/g)).toHaveLength(1);
  });

  it('shows a grey neutral dot, never a green tick', () => {
    expect(html).toMatch(/data-status="neutral"/);
    expect(html).not.toMatch(/success/);
    expect(html).not.toMatch(/lucide-check|lucide-circle-check/);
  });
});

/** The caption-sized form of the same convention (a KPI's note): one owner, one wording. */
describe('NotAssessedNote', () => {
  it('counts what was not assessed', () => {
    const html = renderToStaticMarkup(<NotAssessedNote count={3} />);
    expect(text(html)).toBe('3 not assessed');
    expect(html).toContain('data-honesty="not-assessed"');
  });

  it('says why nothing was assessed', () => {
    const html = renderToStaticMarkup(<NotAssessedNote reason="no licence jurisdictions set" />);
    expect(text(html)).toBe('Not assessed — no licence jurisdictions set');
    expect(html).toContain('data-honesty="not-assessed"');
  });

  it('shows a grey neutral dot, never a green tick', () => {
    const html = renderToStaticMarkup(<NotAssessedNote count={1} />);
    expect(html).toMatch(/data-status="neutral"/);
    expect(html).not.toMatch(/success/);
    expect(html).not.toMatch(/lucide-check|lucide-circle-check/);
  });
});

/** Design brief §7a "Absent ≠ not offered (19)". */
describe('AbsentVertical', () => {
  it.each([
    ['casino', 'no casino'],
    ['live_casino', 'no live casino'],
    ['sports', 'no sports'],
  ] as const)('%s reads "%s" in a small tertiary label', (vertical, label) => {
    const html = renderToStaticMarkup(<AbsentVertical vertical={vertical} />);
    expect(text(html)).toBe(label);
    expect(html).toMatch(/text-xs/);
    expect(html).toMatch(/text-tertiary/);
  });

  it('is never an empty circle', () => {
    const html = renderToStaticMarkup(<AbsentVertical vertical="poker" />);
    expect(text(html)).not.toMatch(/[○◯]/);
    expect(html).not.toMatch(/lucide-circle/);
  });
});

/** Design brief §7a "Unavailable features are visible, not hidden (33)". */
describe('SoonBadge', () => {
  const html = renderToStaticMarkup(<SoonBadge>Open Jira ticket</SoonBadge>);

  it('keeps the option in position at 40% opacity, disabled, with a "soon" badge', () => {
    expect(text(html)).toContain('Open Jira ticket');
    expect(text(html)).toContain('soon');
    expect(html).toMatch(/opacity-40/);
    expect(html).toMatch(/aria-disabled="true"/);
  });

  it('makes the wrapped option inert, so it cannot be focused or clicked', () => {
    const withButton = renderToStaticMarkup(
      <SoonBadge>
        <button type="button">Send webhook</button>
      </SoonBadge>,
    );
    expect(withButton).toMatch(/<span[^>]*\binert=""[^>]*>\s*<button/);
  });

  it('gives no date', () => {
    expect(text(html)).not.toMatch(/\d/);
  });
});

/** Light theme (2026-11-30) Review Focus: loading and "not checked" states stay visible. */
describe('light theme states', () => {
  it('a skeleton block is the hover surface (#EDF2F7), visible on white cards', async () => {
    const { Skeleton } = await import('../ui/skeleton.tsx');
    expect(renderToStaticMarkup(<Skeleton className="h-4" />)).toMatch(/bg-elevated/);
  });

  it('the grey "not checked" dot is not the green done dot', async () => {
    const { StatusDot } = await import('../ui/status-dot.tsx');
    const neutral = renderToStaticMarkup(<StatusDot status="neutral" />);
    const success = renderToStaticMarkup(<StatusDot status="success" />);
    expect(neutral).toMatch(/bg-disabled/);
    expect(neutral).not.toMatch(/bg-success/);
    expect(success).toMatch(/bg-success/);
  });
});
