'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { ChatMessage } from '@/data/generation-store.ts';
import { cn } from '@/lib/cn.ts';
import {
  ASSISTANT,
  CHAT_EMPTY,
  CHAT_EXAMPLES,
  CHAT_LABEL,
  CHAT_PLACEHOLDER,
  CHAT_SUB,
  CHAT_TITLE,
  SEND,
  YOU,
} from '../copy.ts';
import { INPUT_CLASS } from '../../../(onboarding)/onboarding/fields.tsx';

function Bubble({
  role,
  text,
  pending = false,
}: {
  readonly role: ChatMessage['role'];
  readonly text: string;
  readonly pending?: boolean;
}) {
  const mine = role === 'user';
  return (
    <li
      data-role={role}
      {...(pending ? { 'data-pending': 'true' } : {})}
      className={cn('grid max-w-[85%] gap-1', mine ? 'ml-auto justify-items-end' : 'mr-auto')}
    >
      <span className="text-xs text-tertiary">{mine ? YOU : ASSISTANT}</span>
      <p
        className={cn(
          'whitespace-pre-wrap rounded-md px-3 py-2 text-sm leading-relaxed',
          mine ? 'bg-accent-muted text-primary' : 'bg-canvas text-secondary',
          pending ? 'opacity-70' : '',
        )}
      >
        {text}
      </p>
    </li>
  );
}

/**
 * The chat scoped to one generated promotion (decision 31). The history, a message being sent
 * (shown at once, marked pending), and the input. Replies come from fixed rules over the values
 * and the competitor data behind them; a change goes into the promotion, never into the text.
 */
export function ChatPanel({
  messages,
  pending,
  error,
  onSend,
}: {
  readonly messages: readonly ChatMessage[];
  /** The message on its way, shown before the reply lands. */
  readonly pending?: string;
  readonly error?: string;
  readonly onSend: (message: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const end = useRef<HTMLLIElement>(null);
  const busy = pending !== undefined;

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages.length, pending]);

  const send = (text: string) => {
    if (text.trim() === '' || busy) return;
    onSend(text.trim());
    setDraft('');
  };

  return (
    <section
      data-testid="chat"
      aria-labelledby="chat-title"
      className="flex max-h-[calc(100vh-140px)] min-h-[480px] flex-col rounded-md bg-surface shadow-card"
    >
      <div className="grid gap-1 border-b border-subtle p-5">
        <h2 id="chat-title" className="text-base font-bold">
          {CHAT_TITLE}
        </h2>
        <p className="text-small text-tertiary">{CHAT_SUB}</p>
      </div>
      <div className="flex-1 overflow-y-auto p-5">
        {messages.length === 0 && !busy ? (
          <div data-testid="chat-empty" className="grid gap-3">
            <p className="text-small text-tertiary">{CHAT_EMPTY}</p>
            <div className="flex flex-wrap gap-2">
              {CHAT_EXAMPLES.map((example) => (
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
            className="grid gap-4"
          >
            {messages.map((m) => (
              <Bubble key={m.id} role={m.role} text={m.text} />
            ))}
            {pending === undefined ? null : <Bubble role="user" text={pending} pending />}
            <li ref={end} aria-hidden="true" />
          </ol>
        )}
      </div>
      <form
        className="grid gap-2 border-t border-subtle p-4"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        {error === undefined ? null : (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
        <div className="flex items-center gap-2">
          <label htmlFor="chat-input" className="sr-only">
            {CHAT_LABEL}
          </label>
          <input
            id="chat-input"
            data-testid="chat-input"
            value={draft}
            maxLength={2000}
            autoComplete="off"
            placeholder={CHAT_PLACEHOLDER}
            onChange={(e) => setDraft(e.target.value)}
            className={cn(INPUT_CLASS, 'min-w-0 flex-1')}
          />
          <Button type="submit" submitting={busy} disabled={draft.trim() === ''} data-testid="send">
            {SEND}
          </Button>
        </div>
      </form>
    </section>
  );
}
