import Link from 'next/link';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import { Button } from '@/components/ui/button.tsx';
import type { CaptureCompetitor, CaptureSource } from '@/data/capture.ts';
import type { RunFeed, StartPreview } from '@/data/manual-scan.ts';
import { SourceBlock } from './capture-view.tsx';
import {
  CHECKS_HEADING,
  COMPETITORS_HEADING,
  EARLIER_RUNS,
  INTRO_LINES,
  INTRO_TITLE,
  LEARNING_NEEDS_PAGE,
  LINK_COMPARE,
  LINK_COMPLIANCE,
  LINK_DASHBOARD,
  MONTH_LABEL,
  NO_SCAN_YET,
  OWN_HEADING,
  RUN_NEW_SCAN,
  RUN_SCAN,
  SCAN_SUB,
  SCAN_TITLE,
  SOURCES_LINK,
  STOP,
  STOPPING,
  earlierRunLine,
  limitsLine,
  refusalText,
} from './copy.ts';
import type { RunBlock } from './run-steps.ts';
import { earlierRuns, isActive, runBlocks, runDate, runHeader, runStateText } from './run-steps.ts';

/**
 * The scan screen (S10f spec §8), without state: the empty view with "Run scan", the run header
 * (state, spend, calls, Stop), the log by section, the end line with "Run new scan" and the links,
 * and the earlier runs. The live part (`scan-live.tsx`) owns the feed and the actions.
 */

const PANEL = 'grid gap-3 rounded-md bg-surface shadow-card p-4';

export interface ScanViewProps {
  readonly feed: RunFeed;
  readonly preview: StartPreview;
  readonly sources: readonly CaptureSource[];
  readonly competitors: readonly CaptureCompetitor[];
  readonly onRun: () => void;
  readonly onStop: () => void;
  /** Stop was clicked on this page and the feed has not shown it yet. */
  readonly stopping: boolean;
}

const SECTIONS: readonly { readonly id: RunBlock['section']; readonly heading: string }[] = [
  { id: 'own', heading: OWN_HEADING },
  { id: 'competitors', heading: COMPETITORS_HEADING },
  { id: 'checks', heading: CHECKS_HEADING },
];

function Notice({ text }: { readonly text: string }) {
  return (
    <p
      data-testid="scan-notice"
      className="rounded-md border border-default bg-base px-3 py-2 text-small text-secondary"
    >
      {text}
    </p>
  );
}

function RunButton({
  label,
  disabled,
  onRun,
}: {
  readonly label: string;
  readonly disabled: boolean;
  readonly onRun: () => void;
}) {
  return (
    <Button type="button" disabled={disabled} data-testid="scan-run" onClick={onRun}>
      {label}
    </Button>
  );
}

function Log({ blocks }: { readonly blocks: readonly RunBlock[] }) {
  return (
    <>
      {SECTIONS.map(({ id, heading }) => {
        const inSection = blocks.filter((b) => b.section === id);
        if (inSection.length === 0) return null;
        return (
          <section key={id} className="grid gap-3" aria-label={heading}>
            <h2 className="text-sm font-medium text-secondary">{heading}</h2>
            {inSection.map((b) => (
              <SourceBlock
                key={b.key}
                label={b.label}
                steps={b.steps}
                {...(b.detail === undefined ? {} : { detail: b.detail })}
              />
            ))}
          </section>
        );
      })}
    </>
  );
}

function EarlierRuns({ feed }: { readonly feed: RunFeed }) {
  const runs = earlierRuns(feed);
  if (runs.length === 0) return null;
  return (
    <section className="grid gap-2" aria-label={EARLIER_RUNS}>
      <h2 className="text-sm font-medium text-secondary">{EARLIER_RUNS}</h2>
      <ul className="grid rounded-md bg-surface shadow-card px-4 text-small">
        {runs.map((r) => (
          <li
            key={r.id}
            data-testid="earlier-run"
            className="border-b border-subtle py-2.5 text-secondary last:border-b-0"
          >
            {earlierRunLine(
              runDate(r.createdAt) ?? r.createdAt.slice(0, 10),
              runStateText(r, true),
              r.spentUsd,
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ScanView({
  feed,
  preview,
  sources,
  competitors,
  onRun,
  onStop,
  stopping,
}: ScanViewProps) {
  const run = feed.run;
  const active = isActive(run);
  const refusal =
    preview.refusal === undefined ? undefined : refusalText(preview.refusal, preview.limits);
  const blocks = runBlocks(feed, sources, competitors);
  const header = runHeader(feed);
  return (
    <div className="grid gap-6">
      <header className="flex items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-xl font-bold tracking-tight">{SCAN_TITLE}</h1>
          <p className="text-small text-tertiary">{SCAN_SUB}</p>
        </div>
        <div className="flex items-center gap-4">
          <Link
            href="/scan/sources"
            className="rounded-sm text-small text-accent-text hover:underline"
          >
            {SOURCES_LINK}
          </Link>
          {run === undefined ? null : (
            <RunButton
              label={RUN_NEW_SCAN}
              disabled={active || refusal !== undefined}
              onRun={onRun}
            />
          )}
        </div>
      </header>

      {run === undefined ? (
        <section data-testid="scan-intro" className={PANEL}>
          <h2 className="text-sm font-medium text-primary">{INTRO_TITLE}</h2>
          <ul className="grid list-disc gap-1 pl-5 text-sm text-secondary">
            {INTRO_LINES.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="text-small text-tertiary">{limitsLine(preview.limits)}</p>
          <p
            data-testid="scan-month"
            className="flex items-start gap-1.5 text-small text-secondary"
          >
            {MONTH_LABEL}
            <HistoricValue value={{ kind: 'none', reason: NO_SCAN_YET }} />
          </p>
          {refusal === undefined ? null : <Notice text={refusal} />}
          <div>
            <RunButton label={RUN_SCAN} disabled={refusal !== undefined} onRun={onRun} />
          </div>
        </section>
      ) : (
        <section
          data-testid="scan-header"
          data-status={run.status}
          className="flex flex-wrap items-center justify-between gap-4 rounded-md bg-surface shadow-card p-4"
        >
          <div className="grid gap-1">
            <p className="text-sm font-medium text-primary">{header.state}</p>
            <p className="font-mono text-small tabular-nums text-secondary">
              {[header.spend, header.month, header.calls]
                .filter((part) => part !== undefined)
                .join(' · ')}
            </p>
            {run.status === 'learning' ? (
              <p className="text-small text-tertiary">{LEARNING_NEEDS_PAGE}</p>
            ) : null}
            {active && (run.stopRequested || stopping) ? (
              <p className="text-small text-tertiary">{STOPPING}</p>
            ) : null}
          </div>
          {active ? (
            <Button
              type="button"
              variant="secondary"
              data-testid="scan-stop"
              disabled={run.stopRequested || stopping}
              onClick={onStop}
            >
              {STOP}
            </Button>
          ) : (
            <nav className="flex items-center gap-4 text-small" aria-label={SCAN_TITLE}>
              <Link href="/dashboard" className="rounded-sm text-accent-text hover:underline">
                {LINK_DASHBOARD}
              </Link>
              <Link href="/compare" className="rounded-sm text-accent-text hover:underline">
                {LINK_COMPARE}
              </Link>
              <Link href="/compliance" className="rounded-sm text-accent-text hover:underline">
                {LINK_COMPLIANCE}
              </Link>
            </nav>
          )}
        </section>
      )}

      {run !== undefined && !active && refusal !== undefined ? <Notice text={refusal} /> : null}

      <Log blocks={blocks} />
      <EarlierRuns feed={feed} />
    </div>
  );
}
