'use client';

import type { ChatStatus } from 'ai';
import { Square } from 'lucide-react';
import type { ComponentProps, FormEvent, KeyboardEvent, ReactNode } from 'react';
import { Button, type ButtonProps } from '@/components/ui/button.tsx';
import { cn } from '@/lib/cn.ts';

export interface PromptInputMessage {
  readonly text: string;
}

export type PromptInputProps = Omit<ComponentProps<'form'>, 'onSubmit'> & {
  /**
   * Called with the text of the `message` field. The form is not cleared here: a controlled
   * textarea clears its own value once the message is accepted, so a refused one is not lost.
   */
  readonly onSubmit: (message: PromptInputMessage, event: FormEvent<HTMLFormElement>) => void;
};

/**
 * AI Elements prompt input, trimmed and restyled to BetPromo: a form holding the message field and
 * its Send button. Text only: no attachments, model picker, action menu or voice input.
 */
export function PromptInput({ className, onSubmit, ...props }: PromptInputProps) {
  return (
    <form
      {...props}
      className={cn('grid gap-2', className)}
      onSubmit={(event) => {
        event.preventDefault();
        const text = new FormData(event.currentTarget).get('message');
        onSubmit({ text: typeof text === 'string' ? text : '' }, event);
      }}
    />
  );
}

export type PromptInputBodyProps = ComponentProps<'div'>;

/** The field and the button on one line, the button aligned to the field's last line. */
export function PromptInputBody({ className, ...props }: PromptInputBodyProps) {
  return <div className={cn('flex items-end gap-2', className)} {...props} />;
}

/** The design brief §7 input (h-9 minimum, radius-sm, border colour on focus), grown to fit. */
const FIELD =
  'field-sizing-content max-h-40 min-h-9 w-full min-w-0 flex-1 resize-none rounded-sm border border-default bg-surface px-2.5 py-2 text-sm text-primary placeholder:text-tertiary transition-colors duration-150 ease-out focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50';

export type PromptInputTextareaProps = ComponentProps<'textarea'>;

/**
 * The message field. Enter sends, Shift+Enter starts a new line, and Enter while an input method
 * is composing a character does nothing. It sends only through an enabled Send button, so nothing
 * goes out while that button is disabled or has become Stop.
 */
export function PromptInputTextarea({ className, onKeyDown, ...props }: PromptInputTextareaProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const form = event.currentTarget.form;
    const send = form?.querySelector('button[type="submit"]');
    if (!(send instanceof HTMLButtonElement) || send.disabled) return;
    form?.requestSubmit(send);
  };
  return (
    <textarea
      name="message"
      rows={1}
      className={cn(FIELD, className)}
      onKeyDown={handleKeyDown}
      {...props}
    />
  );
}

export type PromptInputSubmitProps = Omit<
  ButtonProps,
  'type' | 'submitting' | 'asChild' | 'children'
> & {
  /** The Send label (copy comes from the screen). */
  readonly children: ReactNode;
  /** The chat's state: `submitted` and `streaming` mean a turn is running. */
  readonly status?: ChatStatus;
  /** Given: while a turn runs the button becomes Stop and calls this. */
  readonly onStop?: () => void;
  /** The Stop label (copy comes from the screen). */
  readonly stopLabel: ReactNode;
};

/**
 * Send, which becomes Stop while a turn runs (spec §8). Without `onStop` a running turn shows the
 * button's own submitting state instead. The label is text, as on every BetPromo button.
 */
export function PromptInputSubmit({
  status = 'ready',
  onStop,
  stopLabel,
  children,
  variant,
  disabled,
  onClick,
  ...props
}: PromptInputSubmitProps) {
  const running = status === 'submitted' || status === 'streaming';
  if (running && onStop !== undefined) {
    return (
      <Button type="button" variant="secondary" data-status={status} onClick={onStop} {...props}>
        <Square aria-hidden="true" />
        {stopLabel}
      </Button>
    );
  }
  return (
    <Button
      type="submit"
      variant={variant}
      submitting={running}
      disabled={disabled}
      data-status={status}
      onClick={onClick}
      {...props}
    >
      {children}
    </Button>
  );
}
