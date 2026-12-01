import { Check, Circle, CircleDot, CircleX, Minus, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import {
  BLOCKED_NOT_CHROME,
  BLOCKED_WHY,
  DOWNLOAD_EXTENSION,
  EMPTY_SUB,
  EMPTY_TITLE,
  GUIDE_STEPS,
  STEP_STATE_LABEL,
} from './copy.ts';
import type { CaptureStep, StepState } from './steps.ts';

/**
 * The scan screen's building blocks (S10d spec §5.3, S10f spec §8), without state: a source's
 * steps, the extension install block and the empty state. Every text comes from `copy.ts` or from
 * the data.
 */

const PANEL = 'grid gap-3 rounded-md bg-surface shadow-card p-4';

const ICON: Readonly<Record<StepState, { readonly Icon: typeof Check; readonly tone: string }>> = {
  done: { Icon: Check, tone: 'text-success' },
  in_progress: { Icon: CircleDot, tone: 'text-info' },
  waiting: { Icon: Circle, tone: 'text-tertiary' },
  skipped: { Icon: Minus, tone: 'text-tertiary' },
  failed: { Icon: CircleX, tone: 'text-danger' },
  partial: { Icon: TriangleAlert, tone: 'text-warning' },
};

function StepLine({ step }: { readonly step: CaptureStep }) {
  const { Icon, tone } = ICON[step.state];
  return (
    <li data-testid="capture-step" data-state={step.state} className="flex items-start gap-2">
      <Icon aria-hidden="true" className={`mt-0.5 size-3.5 shrink-0 ${tone}`} />
      <span className="sr-only">{STEP_STATE_LABEL[step.state]}: </span>
      <span className={step.state === 'done' ? 'text-primary' : 'text-secondary'}>{step.text}</span>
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

/** One source or check of a scan: its name, the website's address, and its steps. */
export function SourceBlock({
  label,
  detail,
  steps,
}: {
  readonly label: string;
  readonly detail?: string;
  readonly steps: readonly CaptureStep[];
}) {
  return (
    <section data-testid="scan-block" data-label={label} className={PANEL}>
      <h3 className="text-sm font-medium text-primary">
        {label}
        {detail === undefined ? null : (
          <span className="ml-2 font-mono text-small font-normal text-tertiary">{detail}</span>
        )}
      </h3>
      <StepList steps={steps} />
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
