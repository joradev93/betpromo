'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { readAgainAction } from './actions.ts';
import { READ_AGAIN, readAgainLabel, readAgainRefused } from './copy.ts';
import type { ReadAgainTarget } from './steps.ts';

/**
 * A "Not read" promotion line's button (owner request 2026-12-03): starts a run that reads only
 * that page again. Disabled while any run is active (one run at a time); a refusal is said under
 * the line in plain words.
 */
export function ReadAgainButton({ target }: { readonly target: ReadAgainTarget }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [refused, setRefused] = useState<string | undefined>(undefined);
  const start = (): void => {
    setRefused(undefined);
    startTransition(async () => {
      try {
        const result = await readAgainAction(target.run, target.itemKey, target.index);
        if ('refused' in result) setRefused(readAgainRefused(result.refused));
        router.refresh();
      } catch (error) {
        console.error('scan: could not read the page again', error);
        setRefused(readAgainRefused(''));
      }
    });
  };
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        data-testid="read-again"
        aria-label={readAgainLabel(target.index, target.name)}
        disabled={target.disabled || pending}
        onClick={start}
      >
        {READ_AGAIN}
      </Button>
      {refused === undefined ? null : (
        <span role="status" className="text-small text-secondary">
          {refused}
        </span>
      )}
    </span>
  );
}
