import type { ReactNode } from 'react';
import { STATUS_CLASS, type Status } from '@/design/semantics.ts';
import { cn } from '@/lib/cn.ts';

export type BadgeVariant = 'neutral' | 'accent' | Status;

const VARIANT: Readonly<Record<'neutral' | 'accent', string>> = {
  neutral: 'border border-subtle bg-elevated text-secondary',
  accent: 'bg-accent-muted text-accent-text',
};

/** Design brief §7 "Badges": radius-sm (not a pill), px-1.5 py-0.5, text-xs, medium weight. */
export function Badge({
  variant = 'neutral',
  className,
  children,
}: {
  readonly variant?: BadgeVariant;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const colour =
    variant === 'neutral' || variant === 'accent' ? VARIANT[variant] : STATUS_CLASS[variant];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs font-medium',
        colour,
        className,
      )}
    >
      {children}
    </span>
  );
}
