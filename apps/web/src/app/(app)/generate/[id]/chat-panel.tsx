'use client';

import { fieldLabel } from '@betpromo/alert/format';
import type { DraftKind, NoticeKind, StepCode } from '@betpromo/generation';
import { Info, TriangleAlert } from 'lucide-react';
import { useRef, useState, useSyncExternalStore } from 'react';
import { plainReasoning } from './plain-reasoning.ts';
import type { StickToBottomContext } from 'use-stick-to-bottom';
import {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtHeader,
  ChainOfThoughtReasoning,
  ChainOfThoughtStep,
} from '@/components/ai-elements/chain-of-thought.tsx';
import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation.tsx';
import { Message, MessageContent, MessageResponse } from '@/components/ai-elements/message.tsx';
import {
  PromptInput,
  PromptInputBody,
  PromptInputSubmit,
  PromptInputTextarea,
} from '@/components/ai-elements/prompt-input.tsx';
import { Button } from '@/components/ui/button.tsx';
import type { ChatMessage } from '@/data/generation-store.ts';
import { MAX_MESSAGE_LENGTH } from '@/lib/chat-limits.ts';
import { cn } from '@/lib/cn.ts';
import {
  ASSISTANT,
  CHAT_EMPTY,
  CHAT_EXAMPLES,
  CHAT_LABEL,
  CHAT_PLACEHOLDER,
  CHAT_SUB,
  CHAT_TITLE,
  COPIED,
  COPY,
  DRAFT_COPY_FAILED,
  DRAFT_KIND,
  DRAFT_NOTE,
  HIDE_REASONING,
  NOTICE_TEXT,
  REPLY_FAILED,
  SCROLL_DOWN,
  SEND,
  SHOW_REASONING,
  STEPS,
  READING,
  STEP_LABEL,
  STOP,
  STOPPED,
  WORKED_FOR,
  WORKING,
  YOU,
  APPROVAL_TITLE,
  APPROVE,
  APPROVE_MESSAGE,
  DECLINE,
  DECLINE_MESSAGE,
} from '../copy.ts';
import type { LiveTurn } from './use-chat-stream.ts';

type Notice = NonNullable<ChatMessage['notices']>[number];
type Draft = NonNullable<ChatMessage['drafts']>[number];

/**
 * Notices about the chat itself (spending limit, simple answers). While a turn runs, its own show
 * above the input; once stored they show under their reply, like any notice, so an old one is
 * never shown as the chat's current state.
 */
const MODE_NOTICES: ReadonlySet<NoticeKind> = new Set([
  'limit_near',
  'limit_reached',
  'simple_mode',
]);
/** Notices that say something went less well than asked: the warning colour. */
const WARNING_NOTICES: ReadonlySet<NoticeKind> = new Set([
  'limit_reached',
  'limit_stopped',
  'unknown_rule',
  'changed_meanwhile',
  'cut_short',
  'refused',
]);

/**
 * The assistant asks to approve a change: its exact text in a card, and, while it is the newest
 * reply and no turn runs, Apply and Cancel (owner request, 2026-12-02: buttons, not "type yes").
 * A button sends a fixed message, never the assistant's text.
 */
function ApprovalCard({
  text,
  onAnswer,
}: {
  readonly text: string;
  readonly onAnswer?: (message: string) => void;
}) {
  return (
    <div
      data-testid="approval"
      className="grid gap-2 rounded-md border border-accent bg-surface p-3 text-sm"
    >
      <span className="text-xs font-semibold text-tertiary">{APPROVAL_TITLE}</span>
      <p className="whitespace-pre-wrap text-primary">{text}</p>
      <div className="flex gap-2">
        {onAnswer === undefined ? null : (
          <>
            <Button
              type="button"
              size="sm"
              data-approval="apply"
              onClick={() => onAnswer(APPROVE_MESSAGE)}
            >
              {APPROVE}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-approval="cancel"
              onClick={() => onAnswer(DECLINE_MESSAGE)}
            >
              {DECLINE}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * A step in plain words. The detail the server sends is the fields a change touches
 * ("0.wagering_requirement"), the kind of draft, or the name of a promotion read in full; the
 * first two are worded here, never shown raw.
 */
export function stepText(code: StepCode, detail?: string): string {
  const label = STEP_LABEL[code];
  if (detail === undefined || detail === '') return label;
  if (code === 'draft') {
    return Object.hasOwn(DRAFT_KIND, detail)
      ? `${label}: ${DRAFT_KIND[detail as DraftKind].toLowerCase()}`
      : label;
  }
  if (code === 'look_up') return `${READING} ${detail}`;
  if (code === 'try_change' || code === 'check') {
    const fields = detail
      .split(',')
      .map((key) => key.trim())
      .filter((key) => key !== '')
      .map((key) => fieldLabel(key.slice(key.indexOf('.') + 1)).toLowerCase());
    return fields.length === 0 ? label : `${label}: ${[...new Set(fields)].join(', ')}`;
  }
  return label;
}

/** How long a stored answer took: from the operator's message to the stored reply. */
function secondsBetween(from: string | undefined, to: string): number | undefined {
  if (from === undefined) return undefined;
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isFinite(ms) && ms >= 0 ? Math.max(1, Math.round(ms / 1000)) : undefined;
}

function NoticeLine({ notice }: { readonly notice: Notice }) {
  const warning = WARNING_NOTICES.has(notice.kind);
  const Icon = warning ? TriangleAlert : Info;
  return (
    <div
      data-testid="chat-notice"
      data-kind={notice.kind}
      className="flex items-start gap-1.5 text-small text-secondary"
    >
      <Icon
        aria-hidden="true"
        className={cn('mt-0.5 size-3.5 shrink-0', warning ? 'text-warning' : 'text-info')}
      />
      <span>{NOTICE_TEXT[notice.kind](notice.detail)}</span>
    </div>
  );
}

/** A drafted headline, copy or terms: its own block, with Copy, never promotion content. */
function DraftBlock({ draft }: { readonly draft: Draft }) {
  const [status, setStatus] = useState<string | undefined>(undefined);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft.text);
      setStatus(COPIED);
    } catch {
      setStatus(DRAFT_COPY_FAILED);
    }
  };
  return (
    <div
      data-testid="draft"
      data-kind={draft.kind}
      className="grid w-full gap-2 rounded-md border border-subtle bg-surface p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-tertiary">{DRAFT_KIND[draft.kind]}</span>
        <Button type="button" size="xs" variant="ghost" onClick={() => void copy()}>
          {COPY}
        </Button>
      </div>
      <div className="whitespace-pre-wrap text-sm text-primary">{draft.text}</div>
      <span className="text-xs text-tertiary">{DRAFT_NOTE}</span>
      <span aria-live="polite" className="text-xs text-tertiary">
        {status}
      </span>
    </div>
  );
}

/** The model's reasoning summary, closed until the operator opens it. */
function Reasoning({ text }: { readonly text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <ChainOfThoughtReasoning
      open={open}
      onOpenChange={setOpen}
      label={open ? HIDE_REASONING : SHOW_REASONING}
    >
      {plainReasoning(text)}
    </ChainOfThoughtReasoning>
  );
}

/** What the assistant did for one answer: open while it runs, closed once stored. */
function Work({
  header,
  steps,
  thinking,
  live,
}: {
  readonly header: string;
  readonly steps: readonly { code: StepCode; detail?: string; active: boolean }[];
  readonly thinking: string;
  readonly live: boolean;
}) {
  return (
    <ChainOfThought data-testid="chain-of-thought" defaultOpen={live}>
      <ChainOfThoughtHeader>{header}</ChainOfThoughtHeader>
      <ChainOfThoughtContent>
        {steps.map((s, i) => (
          <ChainOfThoughtStep
            // Steps only ever append, so the position is a stable key.
            key={i}
            status={s.active ? 'active' : 'complete'}
            label={stepText(s.code, s.detail)}
          />
        ))}
      </ChainOfThoughtContent>
      {thinking === '' ? null : <Reasoning text={thinking} />}
    </ChainOfThought>
  );
}

/** The reply text: markdown for an AI answer, plain text for a rule-based one. */
function ReplyText({ text, markdown }: { readonly text: string; readonly markdown: boolean }) {
  return markdown ? (
    <MessageResponse>{text}</MessageResponse>
  ) : (
    <p className="whitespace-pre-wrap">{text}</p>
  );
}

/**
 * The list items of the turn on its way carry `data-live` instead of `data-role`: an item with
 * `data-role` is a stored message, so "the reply landed" means one more of those.
 */
function UserMessage({ text, live = false }: { readonly text: string; readonly live?: boolean }) {
  return (
    <li {...(live ? { 'data-live': 'user' } : { 'data-role': 'user' })}>
      <Message from="user">
        <span className="text-xs text-tertiary">{YOU}</span>
        <MessageContent>
          <p>{text}</p>
        </MessageContent>
      </Message>
    </li>
  );
}

/**
 * A stored reply. One with steps is an AI answer: its work shows closed above the markdown text.
 * One without steps is a rule-based answer and shows as a plain bubble.
 */
function StoredReply({
  message,
  asked,
  onAnswer,
}: {
  readonly message: ChatMessage;
  readonly asked?: string;
  /** Given only for the newest reply while no turn runs: its confirmation card gets buttons. */
  readonly onAnswer?: (message: string) => void;
}) {
  const steps = message.steps ?? [];
  const ai = steps.length > 0;
  const seconds = secondsBetween(asked, message.createdAt);
  const notices = message.notices ?? [];
  return (
    <li data-role="assistant" data-status={message.status}>
      <Message from="assistant">
        <span className="text-xs text-tertiary">{ASSISTANT}</span>
        {ai ? (
          <Work
            header={seconds === undefined ? STEPS : WORKED_FOR(seconds)}
            steps={steps.map((s) => ({ ...s, active: false }))}
            thinking={message.thinking ?? ''}
            live={false}
          />
        ) : null}
        {message.text === '' && message.status === 'failed' ? (
          <MessageContent>
            <p className="text-danger">{REPLY_FAILED}</p>
          </MessageContent>
        ) : message.text === '' ? null : (
          <MessageContent>
            <ReplyText text={message.text} markdown={ai} />
          </MessageContent>
        )}
        {message.status === 'failed' && message.text !== '' ? (
          <span data-testid="chat-failed" className="text-xs text-danger">
            {REPLY_FAILED}
          </span>
        ) : null}
        {message.status === 'stopped' ? (
          <span data-testid="chat-stopped" className="text-xs text-tertiary">
            {STOPPED}
          </span>
        ) : null}
        {(message.drafts ?? []).map((d, i) => (
          <DraftBlock key={i} draft={d} />
        ))}
        {notices.map((n, i) =>
          n.kind === 'approval' ? (
            <ApprovalCard
              key={i}
              text={n.detail ?? ''}
              {...(onAnswer === undefined ? {} : { onAnswer })}
            />
          ) : (
            <NoticeLine key={i} notice={n} />
          ),
        )}
      </Message>
    </li>
  );
}

/** The reply on its way: busy for assistive technology until it is stored. */
function LiveReply({ live }: { readonly live: LiveTurn }) {
  const ai = live.steps.length > 0;
  const notices = live.notices.filter((n) => !MODE_NOTICES.has(n.kind));
  return (
    <li data-live="assistant" aria-busy="true">
      <Message from="assistant">
        <span className="text-xs text-tertiary">{ASSISTANT}</span>
        {ai || live.text === '' ? (
          <Work
            header={WORKING}
            steps={live.steps.map((s) => ({
              code: s.code,
              ...(s.detail === undefined ? {} : { detail: s.detail }),
              active: s.state === 'active',
            }))}
            thinking={live.thinking}
            live
          />
        ) : null}
        {live.text === '' ? null : (
          <MessageContent>
            <ReplyText text={live.text} markdown={ai} />
          </MessageContent>
        )}
        {live.drafts.map((d, i) => (
          <DraftBlock key={i} draft={d} />
        ))}
        {notices.map((n, i) =>
          n.kind === 'approval' ? (
            <ApprovalCard key={i} text={n.detail ?? ''} />
          ) : (
            <NoticeLine key={i} notice={n} />
          ),
        )}
      </Message>
    </li>
  );
}

/**
 * The chat scoped to one generated promotion (decision 31, S10g). The stored history, the turn on
 * its way (its steps, reasoning, reply and drafts as they stream in), and the input, whose Send
 * becomes Stop while a turn runs. A change goes into the promotion only as a saved structured
 * patch, never through the reply, reasoning or drafts.
 */
/** Nothing to subscribe to: `useSyncExternalStore` only tells the server markup from the live page. */
const noSubscription = (): (() => void) => () => {};

export function ChatPanel({
  messages,
  live,
  busy = false,
  error,
  onSend,
  onStop,
  copy = { title: CHAT_TITLE, sub: CHAT_SUB, examples: CHAT_EXAMPLES },
}: {
  readonly messages: readonly ChatMessage[];
  /** The turn on its way, shown as it streams in. */
  readonly live?: LiveTurn;
  /** A turn is running: Send is Stop. */
  readonly busy?: boolean;
  readonly error?: string;
  readonly onSend: (message: string) => void;
  readonly onStop: () => void;
  /** The panel's words; the generated promotion's by default. */
  readonly copy?: {
    readonly title: string;
    readonly sub: string;
    readonly examples: readonly string[];
  };
}) {
  const [draft, setDraft] = useState('');
  // The field opens once the page is interactive: text typed before that was lost (second user
  // test, 2026-12-02), because the field is reset then and Enter sent the bare form.
  // False in the server markup and while the page hydrates, true once it is interactive.
  const ready = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const conversation = useRef<StickToBottomContext>(null);

  const send = (text: string) => {
    if (text.trim() === '' || busy) return;
    onSend(text.trim());
    setDraft('');
    // The operator may have scrolled up to read: a new message brings the newest ones back into
    // view, and the list follows the reply as it streams in.
    void conversation.current?.scrollToBottom('smooth');
  };

  // Only the turn on its way: a stored notice may be stale (a new day, a newer turn).
  const modeNotices = (live?.notices ?? []).filter((n) => MODE_NOTICES.has(n.kind));

  return (
    <section
      data-testid="chat"
      aria-labelledby="chat-title"
      // The full height of its column, never a max height: the message list's scroll box is
      // `height: 100%`, which resolves only against a definite height. Under a max height it grows
      // with its messages and the wheel scrolls the page instead of the chat. The column (the
      // workspace) sets the height.
      className="flex h-full min-h-[480px] flex-col rounded-md bg-surface shadow-card"
    >
      <div className="grid gap-1 border-b border-subtle p-5">
        <h2 id="chat-title" className="text-base font-bold">
          {copy.title}
        </h2>
        <p className="text-small text-tertiary">{copy.sub}</p>
      </div>
      {/* The message list is the live region; the scroll button stays outside it. */}
      <Conversation role={undefined} contextRef={conversation}>
        <ConversationContent>
          {messages.length === 0 && live === undefined ? (
            <div data-testid="chat-empty" className="grid gap-3">
              <p className="text-small text-tertiary">{CHAT_EMPTY}</p>
              <div className="flex flex-wrap gap-2">
                {copy.examples.map((example) => (
                  <Button
                    key={example}
                    type="button"
                    size="xs"
                    variant="secondary"
                    onClick={() => send(example)}
                  >
                    {example}
                  </Button>
                ))}
              </div>
            </div>
          ) : (
            <ol
              data-testid="messages"
              aria-live="polite"
              aria-relevant="additions"
              className="grid grid-cols-[minmax(0,1fr)] gap-4"
            >
              {messages.map((m, i) => {
                if (m.role === 'user') return <UserMessage key={m.id} text={m.text} />;
                const before = messages[i - 1];
                const newest = i === messages.length - 1 && live === undefined && !busy;
                return (
                  <StoredReply
                    key={m.id}
                    message={m}
                    {...(newest ? { onAnswer: send } : {})}
                    {...(before?.role === 'user' ? { asked: before.createdAt } : {})}
                  />
                );
              })}
              {live === undefined ? null : (
                <>
                  <UserMessage text={live.message} live />
                  <LiveReply live={live} />
                </>
              )}
            </ol>
          )}
        </ConversationContent>
        <ConversationScrollButton label={SCROLL_DOWN} />
      </Conversation>
      <div className="grid gap-2 border-t border-subtle p-4">
        {modeNotices.map((n, i) => (
          <NoticeLine key={i} notice={n} />
        ))}
        {error === undefined ? null : (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
        <PromptInput onSubmit={({ text }) => send(text)}>
          <PromptInputBody>
            <label htmlFor="chat-input" className="sr-only">
              {CHAT_LABEL}
            </label>
            <PromptInputTextarea
              id="chat-input"
              data-testid="chat-input"
              value={draft}
              disabled={!ready}
              maxLength={MAX_MESSAGE_LENGTH}
              autoComplete="off"
              placeholder={CHAT_PLACEHOLDER}
              onChange={(e) => setDraft(e.target.value)}
            />
            {busy ? (
              <PromptInputSubmit
                status="streaming"
                onStop={onStop}
                stopLabel={STOP}
                data-testid="chat-stop"
              >
                {SEND}
              </PromptInputSubmit>
            ) : (
              <PromptInputSubmit
                status="ready"
                stopLabel={STOP}
                disabled={draft.trim() === ''}
                data-testid="send"
              >
                {SEND}
              </PromptInputSubmit>
            )}
          </PromptInputBody>
        </PromptInput>
      </div>
    </section>
  );
}
