'use client';

import type { ReactNode } from 'react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog.tsx';

export interface DestroyedCount {
  readonly label: string;
  /** Text, or a `<HistoricValue>` when the value depends on history that may not exist. */
  readonly value: ReactNode;
}

interface BodyProps {
  readonly title: string;
  readonly description: string;
  readonly counts: readonly DestroyedCount[];
  readonly confirmLabel: string;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

/** The dialog's content: what is destroyed, that it cannot be undone, Cancel and the action. */
export function DestructiveConfirmBody({
  title,
  description,
  counts,
  confirmLabel,
  onCancel,
  onConfirm,
}: BodyProps) {
  return (
    <div data-honesty="destructive-confirm" className="grid gap-4">
      <div className="grid gap-1.5 pr-6">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <p className="text-sm text-secondary">It can&apos;t be undone.</p>
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 rounded-md bg-surface shadow-card px-4 py-3 text-sm">
        {counts.map((c) => (
          <div key={c.label} className="contents">
            <dt className="text-tertiary">{c.label}</dt>
            <dd className="text-right font-mono text-primary">{c.value}</dd>
          </div>
        ))}
      </dl>
      <DialogFooter>
        <Button variant="secondary" data-initial-focus="" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="destructive" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </div>
  );
}

/**
 * Confirmation for a destructive action (design brief §7a "Destructive actions state what is
 * destroyed", decision 25): it names the specific counts and says it cannot be undone — not a
 * generic "are you sure?". The confirm button is styled destructive and never has the default
 * focus: Cancel does, so Enter straight after opening destroys nothing.
 */
export function DestructiveConfirm({
  open,
  onOpenChange,
  ...body
}: Omit<BodyProps, 'onCancel'> & {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        ref={contentRef}
        width="actions"
        onOpenAutoFocus={(event) => {
          // The element marked data-initial-focus (Cancel) takes the focus, never the action.
          event.preventDefault();
          contentRef.current?.querySelector<HTMLElement>('[data-initial-focus]')?.focus();
        }}
      >
        <DestructiveConfirmBody {...body} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
