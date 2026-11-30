import { Check, Circle, CircleDot, CircleX, Minus } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import {
  BLOCKED_NOT_CHROME,
  BLOCKED_RESUME,
  BLOCKED_WHY,
  DOWNLOAD_EXTENSION,
  EMPTY_SUB,
  EMPTY_TITLE,
  GUIDE_STEPS,
  SOURCES_HEADING,
  STEP_STATE_LABEL,
  TRY_AGAIN,
  blockedTitle,
} from './copy.ts';
import type { CaptureStep, SourceLine, StepState } from './steps.ts';

/**
 * The capture screen's blocks (spec §5.3, stage 07 mock), without state: the orchestrator in
 * `capture.tsx` decides what each one shows. Every text comes from `copy.ts` or from the data.
 */

const PANEL = 'grid gap-3 rounded-md border border-subtle bg-surface p-4';

const ICON: Readonly<Record<StepState, { readonly Icon: typeof Check; readonly tone: string }>> = {
  done: { Icon: Check, tone: 'text-success' },
  in_progress: { Icon: CircleDot, tone: 'text-info' },
  waiting: { Icon: Circle, tone: 'text-tertiary' },
  skipped: { Icon: Minus, tone: 'text-tertiary' },
  failed: { Icon: CircleX, tone: 'text-danger' },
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

/** Screen 9: which competitor needs the extension, why, and how to install it, inline. */
export function ExtensionRequired({
  domain,
  extension,
}: {
  readonly domain: string;
  readonly extension: 'missing' | 'not_chrome';
}) {
  return (
    <div
      data-testid="extension-required"
      data-state={extension}
      className="grid gap-3 rounded-md border border-default bg-base p-4"
    >
      <div className="grid gap-1">
        <p className="text-sm font-medium text-primary">{blockedTitle(domain)}</p>
        <p className="text-small text-secondary">{BLOCKED_WHY}</p>
      </div>
      {extension === 'not_chrome' ? (
        <p className="text-small text-secondary">{BLOCKED_NOT_CHROME}</p>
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
          <p className="text-small text-tertiary">{BLOCKED_RESUME}</p>
        </>
      )}
    </div>
  );
}

export function CompetitorBlock({
  domain,
  steps,
  checking = false,
  blocked,
  retry,
}: {
  readonly domain: string;
  readonly steps: readonly CaptureStep[];
  readonly checking?: boolean;
  /** Set when this competitor waits for the extension: the block says how to install it. */
  readonly blocked?: 'missing' | 'not_chrome';
  /** Set when the last learning run failed: "Try again". */
  readonly retry?: { readonly pending: boolean; readonly onRetry: () => void };
}) {
  return (
    <section data-testid="capture-competitor" data-domain={domain} className={PANEL}>
      <h3 className="text-sm font-medium text-primary">{domain}</h3>
      <StepList steps={steps} checking={checking} />
      {blocked === undefined ? null : <ExtensionRequired domain={domain} extension={blocked} />}
      {retry === undefined ? null : (
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={retry.pending}
            onClick={retry.onRetry}
          >
            {TRY_AGAIN}
          </Button>
        </div>
      )}
    </section>
  );
}

/** The operator's own website and files: each waits, or is skipped with its reason. */
export function SourcesBlock({ lines }: { readonly lines: readonly SourceLine[] }) {
  return (
    <section data-testid="capture-sources" className={PANEL}>
      <h3 className="text-sm font-medium text-primary">{SOURCES_HEADING}</h3>
      <ul className="grid gap-3">
        {lines.map((line) => (
          <li key={line.id} data-testid="capture-source" className="grid gap-1">
            <p className="text-sm text-primary">
              {line.label}
              {line.detail === undefined ? null : (
                <span className="ml-2 font-mono text-small text-tertiary">{line.detail}</span>
              )}
            </p>
            <StepList steps={[line.step]} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** No competitors and no own sources (spec §5.5, empty state). */
export function CaptureEmpty() {
  return (
    <div
      data-testid="capture-empty"
      className="grid gap-1 rounded-md border border-subtle bg-surface p-5 text-center"
    >
      <p className="text-sm font-medium text-primary">{EMPTY_TITLE}</p>
      <p className="text-small text-tertiary">{EMPTY_SUB}</p>
    </div>
  );
}
