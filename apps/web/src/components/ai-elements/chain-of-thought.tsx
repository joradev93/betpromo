'use client';

import { Check, ChevronDown } from 'lucide-react';
import { Collapsible } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn.ts';
import { Loader } from './loader.tsx';

export type ChainOfThoughtProps = ComponentProps<typeof Collapsible.Root>;

/**
 * AI Elements chain-of-thought, restyled to BetPromo: what the assistant did for one message, as a
 * list of steps in plain words. Open or closed through `open` / `defaultOpen` / `onOpenChange`
 * (live messages open, stored ones closed); the header toggles it.
 */
export function ChainOfThought({ className, ...props }: ChainOfThoughtProps) {
  return (
    <Collapsible.Root
      data-slot="chain-of-thought"
      className={cn('grid w-full gap-2', className)}
      {...props}
    />
  );
}

/** The chevron turns when its trigger is open. */
const TRIGGER =
  'flex w-full items-center gap-2 rounded-sm text-left text-small text-tertiary transition-colors duration-150 ease-out hover:text-primary [&[data-state=open]>svg:last-child]:rotate-180';

export type ChainOfThoughtHeaderProps = ComponentProps<typeof Collapsible.Trigger>;

/** The toggle line, for example "Working…" while it runs and "Worked for 6 s" after. */
export function ChainOfThoughtHeader({ className, children, ...props }: ChainOfThoughtHeaderProps) {
  return (
    <Collapsible.Trigger className={cn(TRIGGER, className)} {...props}>
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 transition-transform" />
    </Collapsible.Trigger>
  );
}

/** Opening and closing take the drawer timing (design brief §9), without movement. */
const REVEAL =
  'data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 duration-200';

export type ChainOfThoughtContentProps = ComponentProps<'ol'>;

/**
 * The steps, shown while the chain-of-thought is open: an ordered list, so a screen reader hears
 * how many steps there are and where each one sits.
 */
export function ChainOfThoughtContent({ className, ...props }: ChainOfThoughtContentProps) {
  return (
    <Collapsible.Content asChild>
      <ol className={cn('grid gap-1.5', REVEAL, className)} {...props} />
    </Collapsible.Content>
  );
}

/** The spec §6 `step` event states: `active` is running now, its `done` is `complete` here. */
export type ChainOfThoughtStepStatus = 'active' | 'complete';

export type ChainOfThoughtStepProps = ComponentProps<'li'> & {
  readonly label: ReactNode;
  readonly status: ChainOfThoughtStepStatus;
};

/**
 * One step. The running step turns the loader (decision C5) and is the current step; a finished
 * one shows a check in the text colour, never green, because "done" is not "passed" (design brief
 * §7a).
 */
export function ChainOfThoughtStep({
  className,
  label,
  status,
  ...props
}: ChainOfThoughtStepProps) {
  const active = status === 'active';
  return (
    <li
      data-slot="chain-of-thought-step"
      data-status={status}
      {...(active ? { 'aria-current': 'step' as const } : {})}
      className={cn('flex gap-2 text-small', active ? 'text-primary' : 'text-secondary', className)}
      {...props}
    >
      <span className="flex h-[18px] w-3.5 shrink-0 items-center justify-center text-tertiary">
        {active ? <Loader /> : <Check aria-hidden="true" className="size-3.5" />}
      </span>
      <span className="min-w-0 flex-1">{label}</span>
    </li>
  );
}

export type ChainOfThoughtReasoningProps = ComponentProps<typeof Collapsible.Root> & {
  /** The toggle text, for example "Show reasoning". */
  readonly label: ReactNode;
};

/**
 * The model's summarized reasoning, closed until the operator opens it from inside the
 * chain-of-thought (spec C3). Kept apart from the reply: reasoning is never promotion content.
 */
export function ChainOfThoughtReasoning({
  className,
  label,
  children,
  ...props
}: ChainOfThoughtReasoningProps) {
  return (
    <Collapsible.Root
      data-slot="chain-of-thought-reasoning"
      className={cn('grid gap-1.5', className)}
      {...props}
    >
      <Collapsible.Trigger className={cn(TRIGGER, 'w-fit text-xs')}>
        <span>{label}</span>
        <ChevronDown aria-hidden="true" className="size-3 shrink-0 transition-transform" />
      </Collapsible.Trigger>
      <Collapsible.Content
        className={cn(
          'whitespace-pre-wrap border-l-2 border-subtle pl-3 text-small text-secondary',
          REVEAL,
        )}
      >
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
