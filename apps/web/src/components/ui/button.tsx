import { type VariantProps, cva } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/cn.ts';
import { Spinner } from './spinner.tsx';

/** shadcn/ui button, re-tokenised to the design brief §7 "Buttons". No pills, no large sizes. */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm text-sm font-medium transition-colors duration-150 ease-out disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        primary: 'bg-accent text-on-accent hover:bg-accent-hover',
        secondary: 'border border-default bg-surface text-primary hover:bg-elevated',
        ghost: 'text-secondary hover:bg-elevated hover:text-primary',
        destructive: 'border border-danger/40 bg-transparent text-danger hover:bg-danger/10',
      },
      size: {
        md: 'h-8 px-3 py-1.5',
        sm: 'h-7 px-2.5 text-small',
        xs: "h-6 px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    /** Renders the single child element (a link, for example) with the button's styling. */
    readonly asChild?: boolean;
    /** The action is in flight: the one place a spinner may appear. */
    readonly submitting?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  asChild = false,
  submitting = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    // Slot needs exactly one child: the element it styles (a link, for example). No spinner.
    return (
      <Slot.Root data-slot="button" className={classes} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button
      data-slot="button"
      className={classes}
      disabled={submitting || disabled}
      aria-busy={submitting ? true : undefined}
      {...props}
    >
      {submitting ? <Spinner /> : null}
      {children}
    </button>
  );
}

export { buttonVariants };
