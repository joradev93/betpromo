'use client';

import type { Origin } from '@betpromo/generation';
import { ChevronLeftIcon } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { sendChatAction } from '../actions.ts';
import { BACK } from '../copy.ts';
import { ChatPanel } from './chat-panel.tsx';
import { CompliancePanel } from './compliance-panel.tsx';
import { ExportDialog } from './export-dialog.tsx';
import { PromotionCard } from './promotion-card.tsx';
import type { Highlight, Screen } from './turn.ts';
import { applyTurn } from './turn.ts';

/**
 * One generated promotion with its chat (design brief screen 16): the structured promotion and its
 * live compliance on the left, the chat scoped to this offer on the right. A sent message shows at
 * once; when the reply lands, the promotion and the compliance panel take the stored result, and
 * what the edit changed is set off on both (a turn without a patch clears that).
 */
export function PromotionWorkspace({
  id,
  batchId,
  origin,
  jurisdictions,
  initial,
}: {
  readonly id: string;
  readonly batchId: string;
  readonly origin: Origin;
  /** The licences the operator holds. */
  readonly jurisdictions: readonly string[];
  readonly initial: Screen;
}) {
  const [screen, setScreen] = useState<Screen>(initial);
  const [highlight, setHighlight] = useState<Highlight | undefined>(undefined);
  const [pending, setPending] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [, startTransition] = useTransition();

  const send = (message: string) => {
    setPending(message);
    setError(undefined);
    startTransition(async () => {
      const result = await sendChatAction(id, message);
      if (result.ok) {
        const next = applyTurn(screen, result);
        setScreen(next.screen);
        // A turn without a patch changed nothing here: what an earlier edit set off is cleared.
        setHighlight(next.highlight);
      } else {
        setError(result.message);
      }
      setPending(undefined);
    });
  };

  const { promotion } = screen;
  return (
    <div className="grid gap-6">
      <header className="grid gap-2">
        <Link
          href={`/generate?batch=${batchId}`}
          className="inline-flex w-fit items-center gap-1 text-small text-accent-text hover:underline"
        >
          <ChevronLeftIcon aria-hidden="true" className="size-3.5" />
          {BACK}
        </Link>
        <div className="flex items-start justify-between gap-6">
          <div className="grid gap-1.5">
            <h1 className="text-xl font-bold tracking-tight">{promotion.name}</h1>
            <span className="flex flex-wrap gap-2">
              {promotion.verticals.map((v) => (
                <VerticalBadge key={v} vertical={v} />
              ))}
            </span>
          </div>
          <ExportDialog promotion={promotion} fileName={`generated-promotion-${id}.json`} />
        </div>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,420px)] items-start gap-6">
        <div className="grid gap-6">
          <PromotionCard
            promotion={promotion}
            reasons={screen.reasons}
            origin={origin}
            changed={new Set(highlight?.fields ?? [])}
          />
          <CompliancePanel
            report={screen.report}
            jurisdictions={jurisdictions}
            {...(highlight === undefined ? {} : { changed: highlight.rules })}
          />
        </div>
        <div className="sticky top-4">
          <ChatPanel
            messages={screen.messages}
            onSend={send}
            {...(pending === undefined ? {} : { pending })}
            {...(error === undefined ? {} : { error })}
          />
        </div>
      </div>
    </div>
  );
}
