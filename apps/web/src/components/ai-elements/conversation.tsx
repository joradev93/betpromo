'use client';

import { ArrowDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import { StickToBottom, useStickToBottomContext } from 'use-stick-to-bottom';
import { Button, type ButtonProps } from '@/components/ui/button.tsx';
import { cn } from '@/lib/cn.ts';

export type ConversationProps = ComponentProps<typeof StickToBottom>;

/**
 * AI Elements conversation, restyled to BetPromo: the scrolling message area of the chat. It stays
 * pinned to the newest message while a reply streams in, unless the operator has scrolled up.
 */
export function Conversation({ className, ...props }: ConversationProps) {
  return (
    <StickToBottom
      className={cn('relative min-h-0 flex-1 overflow-y-hidden', className)}
      initial="smooth"
      resize="smooth"
      role="log"
      {...props}
    />
  );
}

export type ConversationContentProps = ComponentProps<typeof StickToBottom.Content>;

/** The message list inside the conversation, padded like the chat panel's other sections. */
export function ConversationContent({ className, ...props }: ConversationContentProps) {
  // The right padding keeps a margin for the scroll button, so it never covers a message.
  return (
    <StickToBottom.Content
      className={cn('flex flex-col gap-4 py-5 pr-14 pl-5', className)}
      {...props}
    />
  );
}

export type ConversationScrollButtonProps = Omit<
  ButtonProps,
  'onClick' | 'type' | 'children' | 'aria-label'
> & {
  /** What the arrow does, read by screen readers (the button shows only the arrow). */
  readonly label: string;
};

/**
 * Shown only when the operator has scrolled away from the newest message; a click scrolls back
 * down. A secondary button floating over the list, so it carries the one card shadow.
 */
export function ConversationScrollButton({
  className,
  label,
  ...props
}: ConversationScrollButtonProps) {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();
  if (isAtBottom) return null;
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      aria-label={label}
      // In the right margin the messages keep free (`ConversationContent`), never over their text
      // (third user test, 2026-12-02).
      className={cn('absolute right-2 bottom-4 shadow-card', className)}
      onClick={() => {
        void scrollToBottom();
      }}
      {...props}
    >
      <ArrowDown aria-hidden="true" />
    </Button>
  );
}
