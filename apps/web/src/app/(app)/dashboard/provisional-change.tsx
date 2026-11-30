'use client';

import { type ReactNode, useTransition } from 'react';
import { ProvisionalMatch } from '@/components/honesty/provisional-match.tsx';
import type { MatchDecision } from '@/data/decide-match.ts';
import { decideMatchAction } from './actions.ts';

/**
 * A provisional change in the activity panel, wired to the server action. The handlers call the
 * action with its own arguments only: passing a bound action as `onClick` would send the click
 * event to the server.
 */
export function ProvisionalChange({
  changeId,
  decision,
  children,
}: {
  readonly changeId: number;
  readonly decision?: MatchDecision | undefined;
  readonly children: ReactNode;
}) {
  const [, startTransition] = useTransition();
  const decide = (answer: MatchDecision) => () => {
    startTransition(async () => {
      await decideMatchAction(changeId, answer);
    });
  };
  return (
    <ProvisionalMatch
      decision={decision}
      onConfirm={decide('confirmed')}
      onReject={decide('rejected')}
    >
      {children}
    </ProvisionalMatch>
  );
}
