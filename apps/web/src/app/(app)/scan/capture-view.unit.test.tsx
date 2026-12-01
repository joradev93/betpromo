import { Dialog } from 'radix-ui';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LOG_FORBIDDEN } from '../../../../../extension/src/recon/log.ts';
import { forbiddenClaimsIn } from '@/copy/forbidden.ts';
import type { CaptureCompetitor, CaptureSource } from '@/data/capture.ts';
import type { RunFeed, StartPreview } from '@/data/manual-scan.ts';
import type { RunRow } from '../../../../../worker/src/manual/store.ts';
import { CaptureEmpty, ExtensionRequired, SourceBlock } from './capture-view.tsx';
import * as copy from './copy.ts';
import { ScanView } from './run-view.tsx';
import { StartDialogBody } from './start-dialog.tsx';

/** Visible text of static markup: tags removed, the entities React escapes decoded. */
const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const noop = (): void => undefined;
/** Money amounts are limits and spend the owner set, not machinery. */
const withoutMoney = (t: string): string => t.replace(/\$\d+(?:\.\d{2})?/g, '');

function clean(html: string): void {
  const visible = text(html);
  expect(forbiddenClaimsIn(visible)).toEqual([]);
  expect(LOG_FORBIDDEN.test(withoutMoney(visible))).toBe(false);
}

const states = (html: string): string[] =>
  [...html.matchAll(/data-testid="capture-step" data-state="(\w+)"/g)].map((m) => m[1] ?? '');

const limits = { runUsd: 5, monthUsd: 10, modelCalls: 150 };
const sources: CaptureSource[] = [
  { id: 's-web', kind: 'website', name: 'https://acme.example/promotions' },
  { id: 's-doc', kind: 'document', name: 'terms.pdf' },
];
const competitors: CaptureCompetitor[] = [
  { id: 'c-1', domain: 'vbet.am', url: 'https://www.vbet.am/promotions', learned: false },
];
const preview: StartPreview = {
  toLearn: [{ key: 'competitor:c-1', label: 'vbet.am' }],
  toRead: [],
  limits,
  monthSpent: 0,
  workerRunning: true,
};
const run = (over: Partial<RunRow> = {}): RunRow => ({
  id: 3,
  status: 'running',
  createdAt: '2026-11-30T10:00:00.000Z',
  stopRequested: false,
  limits,
  spentUsd: 0.84,
  modelCalls: 12,
  items: [
    { key: 'own-website', learn: false },
    { key: 'doc:s-doc', learn: false },
    { key: 'competitor:c-1', learn: true },
    { key: 'compliance', learn: false },
    { key: 'comparison', learn: false },
  ],
  ...over,
});
const feed = (over: Partial<RunFeed> = {}): RunFeed => ({
  steps: [],
  workerRunning: true,
  monthSpent: 0.84,
  recent: [],
  ...over,
});

const view = (f: RunFeed, p: StartPreview = preview, stopping = false): string =>
  renderToStaticMarkup(
    <ScanView
      feed={f}
      preview={p}
      sources={sources}
      competitors={competitors}
      onRun={noop}
      onStop={noop}
      stopping={stopping}
    />,
  );

describe('ScanView (spec §8)', () => {
  it('the empty view renders "Run scan", what a scan does and the limits; nothing is done', () => {
    const html = view(feed({ monthSpent: 0 }));
    expect(text(html)).toContain(copy.RUN_SCAN);
    expect(text(html)).not.toContain(copy.RUN_NEW_SCAN);
    for (const line of copy.INTRO_LINES) expect(text(html)).toContain(line);
    expect(text(html)).toContain(copy.limitsLine(limits));
    expect(text(html)).toContain(copy.NOT_READ_YET);
    expect(states(html).every((s) => s === 'waiting')).toBe(true);
    expect(states(html)).toHaveLength(3);
    expect(html).not.toContain('data-testid="scan-stop"');
    // No run ever: the month's spend is a dash with its reason, never "$0.00".
    const month = html.split('data-testid="scan-month"')[1] ?? '';
    expect(month).toContain('data-honesty="historic-value"');
    expect(text(`<p ${month}`)).toContain(`${copy.MONTH_LABEL} — ${copy.NO_SCAN_YET}`);
    expect(text(html)).not.toContain('$0.00');
    clean(html);
  });

  it('the worker not running: a notice with the command, and "Run scan" disabled', () => {
    const html = view(feed(), { ...preview, workerRunning: false, refusal: 'worker_not_running' });
    expect(text(html)).toContain(copy.WORKER_NOT_RUNNING);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="scan-run"/);
    clean(html);
  });

  it('an active run: the header with spend and calls, Stop, and the learning note', () => {
    const html = view(feed({ run: run({ status: 'learning' }) }));
    expect(text(html)).toContain(copy.RUN_STATE.learning);
    expect(text(html)).toContain('$0.84 of $5 this run');
    expect(text(html)).toContain('$0.84 of $10 this month');
    expect(text(html)).toContain('12 of 150 calls');
    expect(text(html)).toContain(copy.LEARNING_NEEDS_PAGE);
    expect(html).toContain('data-testid="scan-stop"');
    // Run new scan is there, but a second run cannot start while this one is active.
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="scan-run"/);
    expect(text(html)).toContain(copy.OWN_HEADING);
    expect(text(html)).toContain(copy.CHECKS_HEADING);
    clean(html);
  });

  it('a stop asked of a running run says the page in hand finishes first', () => {
    const html = view(feed({ run: run({ stopRequested: true }) }));
    expect(text(html)).toContain(copy.STOPPING);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="scan-stop"/);
  });

  it('the ended view renders "Run new scan", the end line and the links', () => {
    const html = view(
      feed({ run: run({ status: 'stopped', endReason: 'run_limit' }), recent: [] }),
    );
    expect(text(html)).toContain(copy.RUN_NEW_SCAN);
    expect(text(html)).toContain(
      'Stopped — the next model call could have passed the $5 limit for one run',
    );
    expect(html).not.toContain('data-testid="scan-stop"');
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*data-testid="scan-run"/);
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('href="/compare"');
    expect(html).toContain('href="/compliance"');
    expect(text(html)).not.toContain(copy.LEARNING_NEEDS_PAGE);
    clean(html);
  });

  it('earlier runs list the others, not the one shown', () => {
    const shown = run({ id: 3, status: 'done' });
    const older = run({ id: 2, status: 'failed', endReason: 'worker_stopped', spentUsd: 0.1 });
    const html = view(feed({ run: shown, recent: [shown, older] }));
    expect(text(html)).toContain(copy.EARLIER_RUNS);
    expect((html.match(/data-testid="earlier-run"/g) ?? []).length).toBe(1);
    expect(text(html)).toContain('The scan stopped unexpectedly');
    expect(text(html)).toContain('$0.10');
  });
});

describe('StartDialogBody (spec §8 confirm dialog)', () => {
  const body = (over: Partial<Parameters<typeof StartDialogBody>[0]> = {}): string =>
    renderToStaticMarkup(
      <Dialog.Root open>
        <StartDialogBody
          preview={{
            ...preview,
            toRead: [
              { key: 'own-website', label: 'https://acme.example/promotions' },
              { key: 'competitor:c-1', label: 'vbet.am' },
            ],
          }}
          hasRun
          extension="connected"
          pending={false}
          onStart={noop}
          onCancel={noop}
          {...over}
        />
      </Dialog.Root>,
    );
  const startDisabled = (html: string): boolean =>
    /<button[^>]*disabled=""[^>]*data-testid="scan-start"/.test(html);

  it('sites to learn, sources to read, the spend line, the worker, Start and Cancel', () => {
    const html = body({ preview: { ...preview, monthSpent: 3.1, toRead: preview.toLearn } });
    expect(text(html)).toContain('This run may spend up to $5. This month: $3.10 of $10.');
    expect(text(html)).toContain(copy.TO_LEARN_HEADING);
    expect(text(html)).toContain('vbet.am');
    expect(text(html)).toContain(copy.WORKER_RUNNING);
    expect(text(html)).toContain(copy.START_SCAN);
    expect(text(html)).toContain(copy.CANCEL);
    expect(html).not.toContain('extension-required');
    expect(startDisabled(html)).toBe(false);
    clean(html);
  });

  it('no run ever: the month is a dash, never $0.00', () => {
    const html = body({ hasRun: false });
    expect(text(html)).toContain(
      `${copy.runMaySpend(5)} ${copy.MONTH_LABEL} — ${copy.NO_SCAN_YET}`,
    );
    expect(text(html)).not.toContain('$0.00');
  });

  it('while the extension is looked for: a skeleton and Start waits', () => {
    const html = body({ extension: 'checking' });
    expect(html).toContain('data-skeleton');
    expect(html).not.toMatch(/animate-spin/);
    expect(startDisabled(html)).toBe(true);
  });

  it('without the extension: the install block names the sites, and Start stays possible', () => {
    const html = body({ extension: 'missing' });
    expect(html).toContain('data-testid="extension-required" data-state="missing"');
    expect(text(html)).toContain(copy.blockedSites(['vbet.am']));
    expect(text(html)).toContain(copy.SKIPPED_WITHOUT);
    expect(startDisabled(html)).toBe(false);
    clean(html);
  });

  it('nothing to learn: says so and never asks for the extension', () => {
    const html = body({ preview: { ...preview, toLearn: [] }, extension: 'checking' });
    expect(text(html)).toContain(copy.NOTHING_TO_LEARN);
    expect(html).not.toContain('data-skeleton');
    expect(startDisabled(html)).toBe(false);
  });

  it('a refusal is said in words and Start is disabled', () => {
    const html = body({
      preview: { ...preview, workerRunning: false },
      refusal: copy.WORKER_NOT_RUNNING,
    });
    expect(text(html)).toContain(copy.WORKER_NOT_RUNNING);
    expect(startDisabled(html)).toBe(true);
    clean(html);
  });
});

describe('SourceBlock', () => {
  it('a label, an optional detail and its steps with their states; no Try again', () => {
    const html = renderToStaticMarkup(
      <SourceBlock
        label="vbet.am"
        steps={[
          { state: 'done', text: copy.LEARNED },
          { state: 'partial', text: copy.partlyRead(copy.itemSummary(3, 3, 1)) },
          { state: 'waiting', text: copy.READ_WAITING },
        ]}
      />,
    );
    expect(states(html)).toEqual(['done', 'partial', 'waiting']);
    expect(text(html)).toContain(`${copy.STEP_STATE_LABEL.partial}: Partly read`);
    // The S10d "Try again" button went away: Run new scan retries (S10f spec §8).
    expect(text(html)).not.toContain('Try again');
    clean(html);
  });
});

describe('ExtensionRequired', () => {
  it('without the extension: names the site, says why, offers Download and the guide', () => {
    const html = renderToStaticMarkup(
      <ExtensionRequired
        title={copy.blockedSites(['vbet.am'])}
        extension="missing"
        note={copy.SKIPPED_WITHOUT}
      />,
    );
    expect(html).toContain('data-testid="extension-required" data-state="missing"');
    expect(text(html)).toContain(copy.blockedTitle('vbet.am'));
    expect(text(html)).toContain(copy.BLOCKED_WHY);
    expect(text(html)).toContain(copy.SKIPPED_WITHOUT);
    expect(html).toContain('href="/api/extension/download"');
    for (const step of copy.GUIDE_STEPS) expect(text(html)).toContain(step);
    clean(html);
  });

  it('outside Chrome: the Chrome-only line and no Download', () => {
    const html = renderToStaticMarkup(
      <ExtensionRequired
        title={copy.blockedSites(['vbet.am', 'casumo.com'])}
        extension="not_chrome"
        note={copy.SKIPPED_WITHOUT}
      />,
    );
    expect(text(html)).toContain(copy.BLOCKED_NOT_CHROME);
    expect(text(html)).toContain('vbet.am and casumo.com need the browser extension');
    expect(html).not.toContain('/api/extension/download');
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
