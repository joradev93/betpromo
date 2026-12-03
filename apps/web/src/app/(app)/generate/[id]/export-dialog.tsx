'use client';

import type { ParsedPromotion } from '@betpromo/domain';
import { CopyIcon, DownloadIcon, FileTextIcon, SendIcon, TicketIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog.tsx';
import type { DemandOption } from '@/data/demand-signals.ts';
import { recordDemandAction } from '../actions.ts';
import { printDraft } from './print-draft.ts';
import {
  COPIED,
  COPY,
  COPY_CONFIG,
  COPY_CONFIG_TEXT,
  COPY_FAILED,
  DOWNLOAD,
  DOWNLOAD_TEXT,
  EXPORT,
  EXPORT_SUB,
  EXPORT_TITLE,
  JIRA,
  JIRA_TEXT,
  PDF,
  PDF_ACTION,
  PDF_TEXT,
  WEBHOOK,
  WEBHOOK_TEXT,
} from '../copy.ts';

/** The exported config: the ParsedPromotion and nothing else, readable JSON. */
export const configJson = (promotion: ParsedPromotion): string =>
  `${JSON.stringify(promotion, null, 2)}\n`;

/** The copy option's line: its outcome ("Copied.") is announced when it changes. */
export function CopyStatus({ text }: { readonly text: string }) {
  return (
    <span role="status" className="text-xs text-tertiary">
      {text}
    </span>
  );
}

function Option({
  icon,
  title,
  text,
  action,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  readonly text: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <span className="flex w-full items-center gap-3">
      <span className="text-accent-text">{icon}</span>
      <span className="grid gap-0.5 text-left">
        <span className="text-sm font-medium text-primary">{title}</span>
        {typeof text === 'string' ? <span className="text-xs text-tertiary">{text}</span> : text}
      </span>
      {action === undefined ? null : <span className="ml-auto">{action}</span>}
    </span>
  );
}

/**
 * A disabled option (decision 33): in position at 40% with a "soon" badge. The badge's content is
 * inert, so a click lands on this row. The row takes focus and is marked disabled, so a keyboard
 * user meets it too; a click, Enter or Space calls `onDemand` (a demand signal) and does nothing
 * else.
 */
export function SoonOption({
  option,
  icon,
  title,
  text,
  onDemand,
}: {
  readonly option: DemandOption;
  readonly icon: ReactNode;
  readonly title: string;
  readonly text: string;
  readonly onDemand: (option: DemandOption) => void;
}) {
  return (
    <div
      data-export-option={option}
      role="button"
      tabIndex={0}
      aria-disabled="true"
      aria-label={`${title}, coming soon`}
      onClick={() => onDemand(option)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onDemand(option);
      }}
      className="flex items-center px-4 py-3 focus-visible:outline-2 focus-visible:outline-focus"
    >
      <SoonBadge>
        <Option icon={icon} title={title} text={text} />
      </SoonBadge>
    </div>
  );
}

/**
 * Export (design brief screen 17, decision 33): Copy config and Download work; Open Jira ticket
 * and Send webhook are shown, disabled, with a "soon" badge. Nothing is published anywhere.
 */
export function ExportDialog({
  promotion,
  fileName,
}: {
  readonly promotion: ParsedPromotion;
  readonly fileName: string;
}) {
  const [copied, setCopied] = useState<string | undefined>(undefined);
  // At most one demand signal per option each time the dialog is opened.
  const recorded = useRef(new Set<DemandOption>());
  const demand = (option: DemandOption) => {
    if (recorded.current.has(option)) return;
    recorded.current.add(option);
    void recordDemandAction(option);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(configJson(promotion));
      setCopied(COPIED);
    } catch {
      setCopied(COPY_FAILED);
    }
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([configJson(promotion)], { type: 'application/json' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.append(a);
    a.click();
    a.remove();
    // Revoked after the click has been handled: revoking at once can cancel the download.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <Dialog
      onOpenChange={() => {
        setCopied(undefined);
        recorded.current = new Set();
      }}
    >
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm" data-testid="open-export">
          {EXPORT}
        </Button>
      </DialogTrigger>
      <DialogContent width="content" data-testid="export-dialog">
        <div className="grid gap-1">
          <DialogTitle>{EXPORT_TITLE}</DialogTitle>
          <DialogDescription>{EXPORT_SUB}</DialogDescription>
        </div>
        <div className="overflow-hidden rounded-sm border border-subtle [&>*]:border-b [&>*]:border-subtle [&>*:last-child]:border-b-0">
          <div data-export-option="copy" className="flex items-center px-4 py-3">
            <Option
              icon={<CopyIcon className="size-4" aria-hidden="true" />}
              title={COPY_CONFIG}
              text={<CopyStatus text={copied ?? COPY_CONFIG_TEXT} />}
              action={
                <Button size="sm" variant="secondary" onClick={() => void copy()}>
                  {COPY}
                </Button>
              }
            />
          </div>
          <div data-export-option="download" className="flex items-center px-4 py-3">
            <Option
              icon={<DownloadIcon className="size-4" aria-hidden="true" />}
              title={DOWNLOAD}
              text={DOWNLOAD_TEXT}
              action={
                <Button size="sm" variant="secondary" onClick={download}>
                  {DOWNLOAD}
                </Button>
              }
            />
          </div>
          <div data-export-option="pdf" className="flex items-center px-4 py-3">
            <Option
              icon={<FileTextIcon className="size-4" aria-hidden="true" />}
              title={PDF}
              text={PDF_TEXT}
              action={
                <Button size="sm" variant="secondary" onClick={() => printDraft(promotion)}>
                  {PDF_ACTION}
                </Button>
              }
            />
          </div>
          <SoonOption
            option="jira"
            icon={<TicketIcon className="size-4" aria-hidden="true" />}
            title={JIRA}
            text={JIRA_TEXT}
            onDemand={demand}
          />
          <SoonOption
            option="webhook"
            icon={<SendIcon className="size-4" aria-hidden="true" />}
            title={WEBHOOK}
            text={WEBHOOK_TEXT}
            onDemand={demand}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
