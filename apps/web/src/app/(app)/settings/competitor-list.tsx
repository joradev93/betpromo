'use client';

import { useState, useTransition } from 'react';
import { DestructiveConfirm } from '@/components/honesty/destructive-confirm.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import { Button } from '@/components/ui/button.tsx';
import { removeCompetitorAction } from './actions.ts';
import {
  CHANGES_RECORDED,
  HISTORY_SINCE,
  NEVER_SCANNED,
  NOT_SCANNED_YET,
  PROMOTIONS_TRACKED,
  REMOVE,
  REMOVE_CONFIRM,
  REMOVE_DESCRIPTION,
  removeTitle,
} from './copy.ts';

/** One competitor as the list and its removal dialog show it. */
export interface CompetitorItem {
  readonly id: string;
  readonly domain: string;
  readonly url?: string;
  readonly promotions: number;
  readonly changes: number;
  /** "20 Nov 2026"; absent when the competitor was never scanned (no history: an em-dash). */
  readonly historySince?: string;
}

/**
 * The monitored competitors on /settings, each with "Remove". Removing opens `DestructiveConfirm`
 * (decision 25): it names the exact promotions and changes destroyed and the date the history
 * starts, says it cannot be undone, and Cancel has the focus. The removal is a hard delete
 * (decision 22).
 */
export function CompetitorList({
  competitors,
}: {
  readonly competitors: readonly CompetitorItem[];
}) {
  const [removing, setRemoving] = useState<CompetitorItem | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  const remove = (c: CompetitorItem): void => {
    startTransition(async () => {
      const result = await removeCompetitorAction(c.id);
      setRemoving(undefined);
      setError(result.ok ? undefined : result.message);
    });
  };

  return (
    <>
      {error === undefined ? null : (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      <ul className="divide-y divide-subtle" data-testid="settings-competitors">
        {competitors.map((c) => (
          <li key={c.id} className="flex h-11 items-center gap-4 text-sm">
            <span className="font-mono text-primary">{c.domain}</span>
            {c.url === undefined ? null : (
              <span className="min-w-0 flex-1 truncate text-xs text-tertiary">{c.url}</span>
            )}
            <Button
              type="button"
              size="xs"
              variant="destructive"
              className="ml-auto"
              aria-label={`${REMOVE} ${c.domain}`}
              onClick={() => {
                setError(undefined);
                setRemoving(c);
              }}
            >
              {REMOVE}
            </Button>
          </li>
        ))}
      </ul>
      <DestructiveConfirm
        open={removing !== undefined}
        onOpenChange={(open) => {
          if (!open && !pending) setRemoving(undefined);
        }}
        title={removing === undefined ? '' : removeTitle(removing.domain)}
        description={
          removing === undefined
            ? ''
            : removing.historySince === undefined
              ? `${REMOVE_DESCRIPTION} ${NEVER_SCANNED}`
              : REMOVE_DESCRIPTION
        }
        counts={
          removing === undefined
            ? []
            : [
                { label: PROMOTIONS_TRACKED, value: String(removing.promotions) },
                { label: CHANGES_RECORDED, value: String(removing.changes) },
                {
                  label: HISTORY_SINCE,
                  // No scan, no history: an em-dash with its reason, never a made-up date (§7a).
                  value:
                    removing.historySince === undefined ? (
                      <HistoricValue value={{ kind: 'none', reason: NOT_SCANNED_YET }} />
                    ) : (
                      removing.historySince
                    ),
                },
              ]
        }
        confirmLabel={REMOVE_CONFIRM}
        onConfirm={() => {
          if (removing !== undefined && !pending) remove(removing);
        }}
      />
    </>
  );
}
