import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { forbiddenClaimsIn } from '@/copy/forbidden.ts';
import * as compliance from '../../app/(app)/compliance/copy.ts';
import SchedulePage from '../../app/(app)/schedule/page.tsx';
import { ComingSoonPage } from './coming-soon-page.tsx';

const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const compliancePage = renderToStaticMarkup(
  <ComingSoonPage
    title={compliance.COMPLIANCE_TITLE}
    sub={compliance.COMPLIANCE_SUB}
    summary={compliance.COMPLIANCE_SUMMARY}
    points={compliance.COMPLIANCE_POINTS}
  />,
);
const schedulePage = renderToStaticMarkup(<SchedulePage />);

describe('coming-soon pages', () => {
  it('say what the feature will do, under a "Coming soon" badge', () => {
    for (const [html, title] of [
      [compliancePage, 'Compliance review'],
      [schedulePage, 'Schedule'],
    ] as const) {
      expect(html).toContain('data-testid="coming-soon"');
      expect(text(html)).toContain(title);
      expect(text(html)).toContain('Coming soon');
      expect(html.match(/<li>/g)?.length).toBeGreaterThanOrEqual(3);
    }
    expect(text(compliancePage)).toContain('privacy policy');
  });

  it('hold no control: nothing on them can be clicked or typed into', () => {
    for (const html of [compliancePage, schedulePage]) {
      expect(html).not.toMatch(/<(button|input|select|textarea|a)\b/);
    }
  });

  it('promise no timing the product does not keep', () => {
    for (const html of [compliancePage, schedulePage])
      expect(forbiddenClaimsIn(text(html))).toEqual([]);
  });
});
