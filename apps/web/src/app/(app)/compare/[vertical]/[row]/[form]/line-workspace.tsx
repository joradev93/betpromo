'use client';

import type { ReactNode } from 'react';
import { useMemo, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { LineKey } from '@/data/line-view.ts';
import type { ChatMessage } from '@/data/generation-store.ts';
import { cn } from '@/lib/cn.ts';
import { generateLineAction } from '../../../actions.ts';
import { ChatPanel } from '../../../../generate/[id]/chat-panel.tsx';
import type { Highlight, TurnStart } from '../../../../generate/[id]/turn.ts';
import { applyTurn, settleMessages } from '../../../../generate/[id]/turn.ts';
import type { ChatStreamHandlers } from '../../../../generate/[id]/use-chat-stream.ts';
import { useChatStream } from '../../../../generate/[id]/use-chat-stream.ts';
import type { LineDraftScreen } from './actions.ts';
import { loadLineScreenAction } from './actions.ts';
import { CHAT_HINT, CHAT_TITLE, TAB_DRAFT } from './copy.ts';
import {
  MoneyAssumptionsContext,
  OpenCalculatorContext,
} from '@/components/promotion/money-summary.tsx';
import type { CalculatorMemory } from './calculator-drawer.tsx';
import { CalculatorDrawer } from './calculator-drawer.tsx';
import { contextOf } from './calculator-inputs.tsx';
import { CompareDrawer } from './compare-drawer.tsx';
import type { CompareColumn } from './compare-table.ts';
import { DraftTab, NoDraft } from './draft-tab.tsx';
import { DRAFT_TAB } from './line-tabs.ts';

const CHAT_EXAMPLES = [
  'How does my offer compare?',
  'What could I improve here?',
  'What do competitors require?',
] as const;

export interface PartyTabView {
  readonly id: string;
  readonly label: string;
  /** How many it has on the line, or why there is no count (`partyCount`). */
  readonly count: string;
  /** Rendered on the server: the party's promotions in full. */
  readonly content: ReactNode;
}

interface State {
  readonly draft: LineDraftScreen | undefined;
  readonly messages: readonly ChatMessage[];
  readonly highlight: Highlight | undefined;
  readonly turn: TurnStart;
}

/**
 * The line page's live part (S10h spec §7.1): the tabs on the left (each party's promotions, then
 * the draft) and the line's chat fixed on the right, which stays as the tab changes. A chat change
 * or a created draft shows at once on the draft tab; when a turn ends, the draft and the chat are
 * read again as stored.
 */
export function LineWorkspace({
  lineKey,
  header,
  gap,
  parties,
  initialTab,
  initialDraft,
  initialMessages,
  jurisdictions,
  compareColumns = [],
}: {
  readonly lineKey: LineKey;
  /**
   * The line's heading, shown at the top of the left column, so the chat column starts at the top
   * of the page and stays put while the page scrolls (owner, 2026-12-02).
   */
  readonly header?: ReactNode;
  readonly gap: boolean;
  readonly parties: readonly PartyTabView[];
  readonly initialTab: string;
  readonly initialDraft: LineDraftScreen | undefined;
  readonly initialMessages: readonly ChatMessage[];
  readonly jurisdictions: readonly string[];
  /** Your promotions and the competitors' on the line, for "Compare all"; the draft is added here. */
  readonly compareColumns?: readonly CompareColumn[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [tab, setTab] = useState(initialTab);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  // What the calculator holds; the cards price with the same assumptions (user test 8).
  const [calculator, setCalculator] = useState<CalculatorMemory | undefined>(undefined);
  const assumptions = useMemo(() => contextOf(calculator), [calculator]);
  const [pending, startTransition] = useTransition();
  const [generateError, setGenerateError] = useState<string | undefined>(undefined);
  const [state, setState] = useState<State>({
    draft: initialDraft,
    messages: initialMessages,
    highlight: undefined,
    turn: { report: initialDraft?.report, fields: [] },
  });
  const changed = useRef(false);

  const open = (id: string) => {
    setTab(id);
    router.replace(`${pathname}?tab=${encodeURIComponent(id)}`, { scroll: false });
  };

  const handlers = useMemo<ChatStreamHandlers>(
    () => ({
      onChange: (event) => {
        changed.current = true;
        setState((s) => {
          if (s.draft === undefined) {
            // A draft created in this turn: shown at once; its origin is read with the turn's end.
            return {
              ...s,
              draft: {
                id: '',
                origin: { kind: 'chat', ...lineKey, covered_by: 0 },
                promotion: event.promotion,
                reasons: event.reasons,
                report: event.report,
              },
            };
          }
          const next = applyTurn({ ...s.draft, messages: s.messages }, event, s.turn);
          return {
            ...s,
            draft: { ...s.draft, ...next.screen },
            highlight: next.highlight,
            turn: { report: s.turn.report, fields: next.highlight.fields },
          };
        });
      },
      onEnd: async (turn, keep) => {
        const stored = await loadLineScreenAction(lineKey);
        const endedAt = Date.now();
        setState((s) => ({
          ...s,
          draft: stored === undefined ? s.draft : stored.draft,
          messages: settleMessages(s.messages, stored?.messages, turn, keep, endedAt),
        }));
        if (changed.current || keep === 'stopped' || keep === 'failed') router.refresh();
      },
    }),
    [lineKey, router],
  );

  const chat = useChatStream(
    `/api/lines/${lineKey.vertical}/${lineKey.row}/${lineKey.form}/chat`,
    handlers,
  );

  const send = (message: string) => {
    if (chat.busy) return;
    changed.current = false;
    setState((s) => ({
      ...s,
      highlight: undefined,
      turn: { report: s.draft?.report, fields: [] },
    }));
    chat.send(message);
  };

  const generate = () => {
    startTransition(async () => {
      setGenerateError(undefined);
      const result = await generateLineAction(lineKey);
      if (!result.ok) {
        setGenerateError(result.message);
        return;
      }
      const stored = await loadLineScreenAction(lineKey);
      setState((s) => ({ ...s, draft: stored?.draft ?? s.draft }));
      router.refresh();
    });
  };

  // Apply from the calculator changed the draft the chat's way: read the draft and the chat again.
  const applied = async () => {
    const stored = await loadLineScreenAction(lineKey);
    setState((s) => ({
      ...s,
      draft: stored?.draft ?? s.draft,
      messages: stored?.messages ?? s.messages,
    }));
    router.refresh();
  };

  const columns: readonly CompareColumn[] = [
    ...(state.draft === undefined
      ? []
      : [
          {
            id: 'draft',
            kind: 'draft' as const,
            party: TAB_DRAFT,
            promotion: state.draft.promotion,
            onLine: state.draft.promotion.components.map((_, i) => i),
          },
        ]),
    ...compareColumns,
  ];

  const tabs = [
    ...parties.map((p) => ({ id: p.id, label: `${p.label} (${p.count})` })),
    { id: DRAFT_TAB, label: TAB_DRAFT },
  ];

  return (
    // The chat column is 640px (owner, 2026-12-02: 200px wider than before) and sticky from the top
    // of the page: the heading sits in the left column, so the chat never moves when the page
    // scrolls and its input is on screen from the first load.
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,640px)] items-start gap-6">
      <OpenCalculatorContext.Provider
        value={columns.length === 0 ? undefined : () => setCalculatorOpen(true)}
      >
        <MoneyAssumptionsContext.Provider value={assumptions}>
          <div className="grid min-w-0 gap-4">
            {header}
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="tablist"
                aria-label="Promotions on this line"
                className="flex flex-wrap gap-2"
              >
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`tab-${t.id}`}
                    aria-selected={tab === t.id}
                    aria-controls={`panel-${t.id}`}
                    data-tab={t.id}
                    onClick={() => open(t.id)}
                    className={cn(
                      'h-9 rounded-md px-3 text-sm font-medium transition-colors duration-150 ease-out',
                      tab === t.id
                        ? 'bg-surface text-primary shadow-card'
                        : 'text-secondary hover:bg-surface hover:text-primary',
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {/* Every promotion on the line side by side, the draft as it is now (owner, 2026-12-03);
              the calculator prices them under the same assumptions (after user test 6). */}
              {columns.length === 0 ? null : (
                <div className="ml-auto flex items-center gap-2">
                  <CalculatorDrawer
                    columns={columns}
                    open={calculatorOpen}
                    onOpenChange={setCalculatorOpen}
                    memory={calculator}
                    onMemory={setCalculator}
                    {...(state.draft === undefined
                      ? {}
                      : { apply: { lineKey, draftId: state.draft.id, onApplied: applied } })}
                  />
                  {columns.length < 2 ? null : <CompareDrawer columns={columns} />}
                </div>
              )}
            </div>
            {parties.map((p) => (
              <div
                key={p.id}
                role="tabpanel"
                id={`panel-${p.id}`}
                aria-labelledby={`tab-${p.id}`}
                hidden={tab !== p.id}
              >
                {p.content}
              </div>
            ))}
            <div
              role="tabpanel"
              id={`panel-${DRAFT_TAB}`}
              aria-labelledby={`tab-${DRAFT_TAB}`}
              hidden={tab !== DRAFT_TAB}
            >
              {state.draft === undefined ? (
                <NoDraft
                  gap={gap}
                  onGenerate={generate}
                  pending={pending}
                  {...(generateError === undefined ? {} : { error: generateError })}
                />
              ) : (
                <DraftTab
                  draft={state.draft}
                  highlight={state.highlight}
                  jurisdictions={jurisdictions}
                />
              )}
            </div>
          </div>
        </MoneyAssumptionsContext.Provider>
      </OpenCalculatorContext.Provider>
      <div data-testid="chat-column" className="sticky top-6 h-[calc(100cqh-48px)]">
        <ChatPanel
          messages={state.messages}
          busy={chat.busy}
          onSend={send}
          onStop={chat.stop}
          copy={{ title: CHAT_TITLE, sub: CHAT_HINT, examples: CHAT_EXAMPLES }}
          {...(chat.live === undefined ? {} : { live: chat.live })}
          {...(chat.error === undefined ? {} : { error: chat.error })}
        />
      </div>
    </div>
  );
}
