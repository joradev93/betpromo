import { Check, Circle, CircleX, LoaderCircle, Minus, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { cn } from '@/lib/cn.ts';
import {
  BLOCKED_NOT_CHROME,
  BLOCKED_WHY,
  DOWNLOAD_EXTENSION,
  EMPTY_SUB,
  EMPTY_TITLE,
  GUIDE_STEPS,
  HIDE,
  SHOW_ALL,
  STEP_STATE_LABEL,
  foldedSummary,
} from './copy.ts';
import { ReadAgainButton } from './read-again-button.tsx';
import type { CaptureStep, StepState } from './steps.ts';

/**
 * The scan screen's building blocks (S10d spec §5.3, S10f spec §8), without state: a source's
 * steps, the extension install block and the empty state. Every text comes from `copy.ts` or from
 * the data.
 */

const PANEL = 'grid gap-3 rounded-md bg-surface shadow-card p-4';

const ICON: Readonly<Record<StepState, { readonly Icon: typeof Check; readonly tone: string }>> = {
  done: { Icon: Check, tone: 'text-success' },
  // A step that is running now turns (not a page-load spinner: no data-spinner).
  in_progress: { Icon: LoaderCircle, tone: 'animate-spin text-info' },
  waiting: { Icon: Circle, tone: 'text-tertiary' },
  skipped: { Icon: Minus, tone: 'text-tertiary' },
  failed: { Icon: CircleX, tone: 'text-danger' },
  partial: { Icon: TriangleAlert, tone: 'text-warning' },
};

function StepLine({ step, seq }: { readonly step: CaptureStep; readonly seq?: number }) {
  const { Icon, tone } = ICON[step.state];
  return (
    <li
      data-testid="capture-step"
      data-state={step.state}
      {...(seq === undefined ? {} : { 'data-seq': seq })}
      className="flex items-start gap-2"
    >
      <Icon aria-hidden="true" className={`mt-0.5 size-3.5 shrink-0 ${tone}`} />
      <span className="sr-only">{STEP_STATE_LABEL[step.state]}: </span>
      <span className={step.state === 'done' ? 'text-primary' : 'text-secondary'}>{step.text}</span>
      {step.readAgain === undefined ? null : (
        <span className="-my-1 ml-auto shrink-0 pl-2">
          <ReadAgainButton target={step.readAgain} />
        </span>
      )}
    </li>
  );
}

export function StepList({
  steps,
  checking = false,
}: {
  readonly steps: readonly CaptureStep[];
  /** The extension has not answered yet: the learning line is not known, so it is a skeleton. */
  readonly checking?: boolean;
}) {
  return (
    <ul className="grid gap-1.5 text-sm">
      {checking ? (
        <li aria-hidden="true">
          <Skeleton className="h-4 w-72" />
        </li>
      ) : null}
      {steps.map((step, i) => (
        <StepLine key={`${String(i)}-${step.text}`} step={step} />
      ))}
    </ul>
  );
}

/** Screen 9: which sites need the extension, why, and how to install it, inline. */
export function ExtensionRequired({
  title,
  extension,
  note,
}: {
  /** Names the sites (`blockedTitle`, `blockedSites`). */
  readonly title: string;
  readonly extension: 'missing' | 'not_chrome';
  /** What happens to this site without the extension. */
  readonly note: string;
}) {
  return (
    <div
      data-testid="extension-required"
      data-state={extension}
      className="grid gap-3 rounded-md border border-default bg-base p-4"
    >
      <div className="grid gap-1">
        <p className="text-sm font-medium text-primary">{title}</p>
        <p className="text-small text-secondary">{BLOCKED_WHY}</p>
      </div>
      {extension === 'not_chrome' ? (
        <>
          <p className="text-small text-secondary">{BLOCKED_NOT_CHROME}</p>
          <p className="text-small text-tertiary">{note}</p>
        </>
      ) : (
        <>
          <ol className="grid list-decimal gap-2 pl-5 text-sm text-secondary">
            {GUIDE_STEPS.map((step, i) => (
              <li key={step}>
                {step}
                {i === 0 ? (
                  <>
                    {' '}
                    <Button asChild variant="secondary" size="sm">
                      <a href="/api/extension/download" download>
                        {DOWNLOAD_EXTENSION}
                      </a>
                    </Button>
                  </>
                ) : null}
              </li>
            ))}
          </ol>
          <p className="text-small text-tertiary">{note}</p>
        </>
      )}
    </div>
  );
}

/**
 * A run's step list: newest line first, so the line being read is on top. The lines at `foldable`
 * (finished promotion pages) are folded into one summary line with "Show all"; failed, skipped and
 * running lines stay in view. Each line keeps its place in time as `data-seq` (0 = oldest).
 */
function NewestFirst({
  steps,
  foldable,
}: {
  readonly steps: readonly CaptureStep[];
  readonly foldable: ReadonlySet<number>;
}) {
  const order = steps.map((step, seq) => ({ step, seq })).reverse();
  const folded = order.filter((l) => foldable.has(l.seq));
  const at = order.findIndex((l) => foldable.has(l.seq));
  const line = (l: { step: CaptureStep; seq: number }) => (
    <StepLine key={`${String(l.seq)}-${l.step.text}`} step={l.step} seq={l.seq} />
  );
  return (
    <ul className="grid gap-1.5 text-sm">
      {order.map((l, i) => {
        if (foldable.has(l.seq)) {
          return i === at ? (
            <li key="folded" data-testid="scan-folded">
              <details className="group">
                <summary className="flex cursor-pointer list-none items-start gap-2 text-secondary [&::-webkit-details-marker]:hidden">
                  <Check aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-success" />
                  <span>
                    {foldedSummary(folded.length)}{' '}
                    <span className="text-accent-text group-open:hidden">{SHOW_ALL}</span>
                    <span className="hidden text-accent-text group-open:inline">{HIDE}</span>
                  </span>
                </summary>
                <ul className="mt-1.5 grid gap-1.5 pl-5.5">{folded.map(line)}</ul>
              </details>
            </li>
          ) : null;
        }
        return line(l);
      })}
    </ul>
  );
}

/** One source or check of a scan: its name, the website's address, and its steps. */
export function SourceBlock({
  label,
  detail,
  steps,
  newestFirst = false,
  foldable,
  current = false,
}: {
  readonly label: string;
  readonly detail?: string;
  readonly steps: readonly CaptureStep[];
  /** A run's log: newest line first, finished promotion lines folded (`foldable`). */
  readonly newestFirst?: boolean;
  readonly foldable?: ReadonlySet<number>;
  /** The source being read right now: marked with the accent border. */
  readonly current?: boolean;
}) {
  return (
    <section
      data-testid="scan-block"
      data-label={label}
      {...(current ? { 'data-current': 'true' } : {})}
      className={cn(PANEL, current && 'border-l-2 border-l-accent')}
    >
      <h3 className="text-sm font-medium text-primary">
        {label}
        {detail === undefined ? null : (
          <span className="ml-2 font-mono text-small font-normal text-tertiary">{detail}</span>
        )}
      </h3>
      {newestFirst ? (
        <NewestFirst steps={steps} foldable={foldable ?? new Set()} />
      ) : (
        <StepList steps={steps} />
      )}
    </section>
  );
}

/** No competitors and no own sources (spec §5.5, empty state). */
export function CaptureEmpty() {
  return (
    <div
      data-testid="capture-empty"
      className="grid gap-1 rounded-md bg-surface shadow-card p-5 text-center"
    >
      <p className="text-sm font-medium text-primary">{EMPTY_TITLE}</p>
      <p className="text-small text-tertiary">{EMPTY_SUB}</p>
    </div>
  );
}
