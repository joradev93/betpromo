'use client';

import type { Origin } from '@betpromo/generation';
import { ChevronLeftIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { loadScreenAction } from '../actions.ts';
import { BACK } from '../copy.ts';
import { ChatPanel } from './chat-panel.tsx';
import { CompliancePanel } from './compliance-panel.tsx';
import { ExportDialog } from './export-dialog.tsx';
import { PromotionCard } from './promotion-card.tsx';
import type { Highlight, Screen, TurnStart } from './turn.ts';
import { applyTurn, settleTurn } from './turn.ts';
import type { ChatStreamHandlers } from './use-chat-stream.ts';
import { useChatStream } from './use-chat-stream.ts';

interface State {
  readonly screen: Screen;
  /** What the running or last turn changed; undefined once a new turn starts. */
  readonly highlight: Highlight | undefined;
  /** Where the running turn started. */
  readonly turn: TurnStart;
}

/**
 * One generated promotion with its chat (design brief screen 16): the structured promotion and its
 * live compliance on the left, the chat scoped to this offer on the right. A sent message shows at
 * once and the reply streams in; each change the turn saves updates the promotion and the
 * compliance panel at once, with what it changed set off on both. When the turn ends, however it
 * ends, the promotion, its compliance and the chat are read back as stored.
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
  const router = useRouter();
  const [state, setState] = useState<State>({
    screen: initial,
    highlight: undefined,
    turn: { report: initial.report, fields: [] },
  });
  /** Whether the running turn saved a change. */
  const changed = useRef(false);

  const handlers = useMemo<ChatStreamHandlers>(
    () => ({
      onChange: (event) => {
        changed.current = true;
        setState((s) => {
          const next = applyTurn(s.screen, event, s.turn);
          return {
            screen: next.screen,
            highlight: next.highlight,
            turn: { report: s.turn.report, fields: next.highlight.fields },
          };
        });
      },
      onEnd: async (turn, keep) => {
        // Read back after every end: a stopped or broken turn may have saved a change whose
        // `change` event never arrived. What it set off live stays set off.
        const stored = await loadScreenAction(id);
        const endedAt = Date.now();
        setState((s) => ({ ...s, screen: settleTurn(s.screen, stored, turn, keep, endedAt) }));
        // The list and other pages were rendered before a change: read them again. A stop or a
        // broken stream may have saved one unseen.
        if (changed.current || keep === 'stopped' || keep === 'failed') router.refresh();
      },
    }),
    [id, router],
  );

  const chat = useChatStream(`/api/generate/${encodeURIComponent(id)}/chat`, handlers);

  const send = (message: string) => {
    if (chat.busy) return;
    changed.current = false;
    // A new turn: what the last one set off is cleared, and this one is measured from here.
    setState((s) => ({
      ...s,
      highlight: undefined,
      turn: { report: s.screen.report, fields: [] },
    }));
    chat.send(message);
  };

  const { screen, highlight } = state;
  const { promotion } = screen;
  return (
    // Two columns from the top: the promotion on the left, its header and Export included, and the
    // chat on the right. The chat column is as tall as the scrolling area (`100cqh` of the shell's
    // `main`, less its 24px padding top and bottom) and sticks, so it stays put while the page
    // scrolls.
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,480px)] items-start gap-6">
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
      <div data-testid="chat-column" className="sticky top-6 h-[calc(100cqh-48px)]">
        <ChatPanel
          messages={screen.messages}
          busy={chat.busy}
          onSend={send}
          onStop={chat.stop}
          {...(chat.live === undefined ? {} : { live: chat.live })}
          {...(chat.error === undefined ? {} : { error: chat.error })}
        />
      </div>
    </div>
  );
}
