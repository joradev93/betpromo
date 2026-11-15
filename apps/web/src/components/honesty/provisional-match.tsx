'use client';

import { type ReactNode, useId } from 'react';
import { Badge } from '@/components/ui/badge.tsx';
import { Button } from '@/components/ui/button.tsx';

/**
 * An ambiguous match between scans (design brief §7a "Provisional results are labelled",
 * decision 40). It defaults to "same, changed", is shown at once marked provisional, and carries
 * confirm and reject inline on the change itself — never in a separate queue, never waiting.
 * A rejection says the two are not the same (docs/promotion-identity.md), so the row stops
 * claiming "Same, changed" once rejected.
 */
export function ProvisionalMatch({
  children,
  decision,
  onConfirm,
  onReject,
}: {
  readonly children: ReactNode;
  readonly decision?: 'confirmed' | 'rejected' | undefined;
  readonly onConfirm: () => void;
  readonly onReject: () => void;
}) {
  const itemId = useId();
  return (
    <div data-honesty="provisional" className="flex items-center gap-2 text-sm">
      <span id={itemId} className="text-primary">
        {children}
      </span>
      <span className="text-secondary">
        {decision === 'rejected' ? 'Not the same promotion' : 'Same, changed'}
      </span>
      {decision === undefined ? (
        <>
          <Badge>Provisional</Badge>
          <span className="ml-auto flex gap-1">
            <Button variant="secondary" size="xs" onClick={onConfirm} aria-describedby={itemId}>
              Confirm
            </Button>
            <Button variant="ghost" size="xs" onClick={onReject} aria-describedby={itemId}>
              Reject
            </Button>
          </span>
        </>
      ) : (
        <span className="ml-auto text-xs text-tertiary">
          {decision === 'confirmed' ? 'Confirmed' : 'Rejected'}
        </span>
      )}
    </div>
  );
}
