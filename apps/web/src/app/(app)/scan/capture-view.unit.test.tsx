import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LOG_FORBIDDEN } from '../../../../../extension/src/recon/log.ts';
import { forbiddenClaimsIn } from '@/copy/forbidden.ts';
import type { CaptureCompetitor } from '@/data/capture.ts';
import { CaptureEmpty, CompetitorBlock, SourcesBlock } from './capture-view.tsx';
import * as copy from './copy.ts';
import { captureSteps, sourceSteps } from './steps.ts';

/** Visible text of static markup: tags removed, the entities React escapes decoded. */
const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const noop = (): void => undefined;

const fresh: CaptureCompetitor = {
  id: 'c-1',
  domain: 'leovegas.com',
  url: 'https://www.leovegas.com/promotions',
  learned: false,
};

function clean(html: string): void {
  const visible = text(html);
  expect(forbiddenClaimsIn(visible)).toEqual([]);
  expect(LOG_FORBIDDEN.test(visible)).toBe(false);
}

describe('CompetitorBlock', () => {
  it('a learned competitor: two steps with their states, no install block, no Try again', () => {
    const html = renderToStaticMarkup(
      <CompetitorBlock
        domain="leovegas.com"
        steps={captureSteps({ ...fresh, learned: true }, undefined, 'connected')}
      />,
    );
    expect(html).toContain('data-domain="leovegas.com"');
    expect(
      [...html.matchAll(/data-testid="capture-step" data-state="(\w+)"/g)].map((m) => m[1]),
    ).toEqual(['done', 'waiting']);
    expect(text(html)).toContain(copy.ALREADY_LEARNED);
    expect(text(html)).toContain(copy.SCAN_NOT_RUN);
    expect(html).not.toContain('extension-required');
    expect(text(html)).not.toContain(copy.TRY_AGAIN);
    clean(html);
  });

  it('blocked without the extension: names the competitor, says why, offers Download and the guide', () => {
    const html = renderToStaticMarkup(
      <CompetitorBlock
        domain="leovegas.com"
        steps={captureSteps(fresh, undefined, 'missing')}
        blocked="missing"
      />,
    );
    expect(html).toContain('data-testid="extension-required" data-state="missing"');
    expect(text(html)).toContain(copy.blockedTitle('leovegas.com'));
    expect(text(html)).toContain(copy.BLOCKED_WHY);
    expect(html).toContain('href="/api/extension/download"');
    for (const step of copy.GUIDE_STEPS) expect(text(html)).toContain(step);
    clean(html);
  });

  it('blocked outside Chrome: the Chrome-only line and no Download', () => {
    const html = renderToStaticMarkup(
      <CompetitorBlock
        domain="leovegas.com"
        steps={captureSteps(fresh, undefined, 'not_chrome')}
        blocked="not_chrome"
      />,
    );
    expect(text(html)).toContain(copy.BLOCKED_NOT_CHROME);
    expect(html).not.toContain('/api/extension/download');
    clean(html);
  });

  it('a failed run: the plain reason and Try again', () => {
    const html = renderToStaticMarkup(
      <CompetitorBlock
        domain="leovegas.com"
        steps={captureSteps(
          fresh,
          {
            runId: 'r',
            state: { state: 'failed', log: ['Opened leovegas.com/promotions'], reason: 'no_tab' },
          },
          'connected',
        )}
        retry={{ pending: false, onRetry: noop }}
      />,
    );
    expect(text(html)).toContain(copy.notLearned(copy.failureText('no_tab')));
    // Drawn and read out as failed, never as waiting.
    expect(
      [...html.matchAll(/data-testid="capture-step" data-state="(\w+)"/g)].map((m) => m[1]),
    ).toEqual(['done', 'failed', 'waiting']);
    expect(text(html)).toContain(
      `${copy.STEP_STATE_LABEL.failed}: ${copy.notLearned(copy.failureText('no_tab'))}`,
    );
    expect(text(html)).not.toContain(`${copy.STEP_STATE_LABEL.waiting}: ${copy.notLearned('')}`);
    expect(text(html)).toContain(copy.TRY_AGAIN);
    clean(html);
  });

  it('checking for the extension: a skeleton, never a spinner', () => {
    const html = renderToStaticMarkup(
      <CompetitorBlock
        domain="leovegas.com"
        steps={captureSteps(fresh, undefined, 'connected').slice(-1)}
        checking
      />,
    );
    expect(html).toContain('data-skeleton');
    expect(html).not.toMatch(/animate-spin/);
  });
});

describe('SourcesBlock', () => {
  it('the website and each file wait; no website is skipped with its reason', () => {
    const html = renderToStaticMarkup(
      <SourcesBlock
        lines={sourceSteps([{ id: 'd', kind: 'document', name: 'q3-promos.pdf' }], false)}
      />,
    );
    expect(text(html)).toContain(copy.NO_WEBSITE);
    expect(text(html)).toContain('q3-promos.pdf');
    expect(text(html)).toContain(copy.READING_NOT_RUN);
    expect([...html.matchAll(/data-state="(\w+)"/g)].map((m) => m[1])).toEqual([
      'skipped',
      'waiting',
    ]);
    clean(html);
  });
});

describe('CaptureEmpty', () => {
  it('says there is nothing to scan yet', () => {
    const html = renderToStaticMarkup(<CaptureEmpty />);
    expect(text(html)).toContain(copy.EMPTY_TITLE);
    clean(html);
  });
});
