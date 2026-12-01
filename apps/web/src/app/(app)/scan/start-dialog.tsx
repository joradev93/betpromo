'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import type { StartPreview } from '@/data/manual-scan.ts';
import { extensionBridge, ping } from '@/lib/extension-bridge.ts';
import type { NavigatorLike } from '../extension/detect.ts';
import { browserSupport } from '../extension/detect.ts';
import { startScanAction } from './actions.ts';
import { withTimeout } from './learning-loop.ts';
import { ExtensionRequired } from './capture-view.tsx';
import {
  CANCEL,
  CHECKING_EXTENSION,
  CHECKS_AFTER,
  DIALOG_TITLE,
  MONTH_LABEL,
  NO_SCAN_YET,
  NOTHING_TO_LEARN,
  SKIPPED_WITHOUT,
  START_SCAN,
  TO_LEARN_HEADING,
  TO_READ_HEADING,
  WORKER_NOT_RUNNING,
  WORKER_RUNNING,
  blockedSites,
  refusalText,
  runMaySpend,
  spendLine,
} from './copy.ts';
import type { ExtensionState } from './steps.ts';

type Extension = ExtensionState | 'checking';

function SiteList({ labels }: { readonly labels: readonly string[] }) {
  return (
    <ul className="grid gap-1 text-sm text-primary">
      {labels.map((label) => (
        <li key={label} className="truncate font-mono text-small">
          {label}
        </li>
      ))}
    </ul>
  );
}

export interface StartDialogBodyProps {
  readonly preview: StartPreview;
  /** A run exists (this month or before): without one the month's spend is a dash. */
  readonly hasRun: boolean;
  readonly extension: Extension;
  readonly refusal?: string;
  readonly pending: boolean;
  readonly onStart: () => void;
  readonly onCancel: () => void;
}

/** The dialog's content, without state (rendered inside a Radix dialog). */
export function StartDialogBody({
  preview,
  hasRun,
  extension,
  refusal,
  pending,
  onStart,
  onCancel,
}: StartDialogBodyProps) {
  const needsCheck = preview.toLearn.length > 0;
  const labels = preview.toLearn.map((i) => i.label);
  return (
    <div data-testid="scan-dialog" className="grid gap-4">
      <div className="grid gap-1.5 pr-6">
        <DialogTitle>{DIALOG_TITLE}</DialogTitle>
        <DialogDescription>
          {hasRun ? (
            spendLine(preview.limits.runUsd, preview.monthSpent, preview.limits.monthUsd)
          ) : (
            <>
              {runMaySpend(preview.limits.runUsd)} {MONTH_LABEL}{' '}
              <HistoricValue value={{ kind: 'none', reason: NO_SCAN_YET }} />
            </>
          )}
        </DialogDescription>
      </div>

      <section className="grid gap-2" aria-label={TO_LEARN_HEADING}>
        <h3 className="text-sm font-medium text-secondary">{TO_LEARN_HEADING}</h3>
        {needsCheck ? (
          <SiteList labels={labels} />
        ) : (
          <p className="text-small text-tertiary">{NOTHING_TO_LEARN}</p>
        )}
        {!needsCheck ? null : extension === 'checking' ? (
          <div className="grid gap-1">
            <span className="sr-only">{CHECKING_EXTENSION}</span>
            <Skeleton className="h-4 w-72" />
          </div>
        ) : extension === 'connected' ? null : (
          <ExtensionRequired
            title={blockedSites(labels)}
            extension={extension}
            note={SKIPPED_WITHOUT}
          />
        )}
      </section>

      <section className="grid gap-2" aria-label={TO_READ_HEADING}>
        <h3 className="text-sm font-medium text-secondary">{TO_READ_HEADING}</h3>
        <SiteList labels={preview.toRead.map((i) => i.label)} />
        <p className="text-small text-tertiary">{CHECKS_AFTER}</p>
      </section>

      <p data-testid="scan-worker" className="text-small text-secondary">
        {preview.workerRunning ? WORKER_RUNNING : WORKER_NOT_RUNNING}
      </p>
      {refusal === undefined ? null : (
        <p
          data-testid="scan-refusal"
          className="rounded-md border border-default bg-base px-3 py-2 text-small text-secondary"
        >
          {refusal}
        </p>
      )}

      <DialogFooter>
        <Button variant="secondary" type="button" onClick={onCancel}>
          {CANCEL}
        </Button>
        <Button
          type="button"
          data-testid="scan-start"
          disabled={pending || refusal !== undefined || (needsCheck && extension === 'checking')}
          onClick={onStart}
        >
          {START_SCAN}
        </Button>
      </DialogFooter>
    </div>
  );
}

/**
 * The confirm dialog before every run (S10f spec §8, M3): the sites to learn and whether they need
 * the extension (the S10d install block), the sources to read, what this run may spend and the
 * month so far, and the worker state. "Start scan" starts the run; a refusal is said in words.
 * The extension is pinged only here, after the click — never on page load (spec §4).
 */
export function StartDialog({
  preview,
  hasRun,
  onClose,
}: {
  readonly preview: StartPreview;
  readonly hasRun: boolean;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const needsCheck = preview.toLearn.length > 0;
  const [extension, setExtension] = useState<Extension>('checking');
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!needsCheck) return;
    let cancelled = false;
    void withTimeout(ping(extensionBridge()), false).then((found) => {
      if (cancelled) return;
      setExtension(
        found
          ? 'connected'
          : browserSupport(navigator as NavigatorLike) === 'chrome'
            ? 'missing'
            : 'not_chrome',
      );
    });
    return () => {
      cancelled = true;
    };
  }, [needsCheck]);

  const refusal =
    refused ??
    (preview.refusal === undefined ? undefined : refusalText(preview.refusal, preview.limits));

  const start = (): void => {
    startTransition(async () => {
      try {
        const result = await startScanAction();
        if ('refused' in result) {
          setRefused(refusalText(result.refused, preview.limits));
          router.refresh();
          return;
        }
        onClose();
        router.refresh();
      } catch (error) {
        console.error('scan: could not start', error);
        setRefused(refusalText('', preview.limits));
      }
    });
  };

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent width="content" className="max-h-[85vh] overflow-y-auto">
        <StartDialogBody
          preview={preview}
          hasRun={hasRun}
          extension={extension}
          {...(refusal === undefined ? {} : { refusal })}
          pending={pending}
          onStart={start}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}
