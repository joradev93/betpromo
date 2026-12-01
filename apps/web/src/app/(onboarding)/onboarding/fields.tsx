import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/cn.ts';

/** Design brief §7 "Inputs": h-9, surface, default border, radius-sm; focus is a border change. */
export const INPUT_CLASS =
  'h-9 rounded-sm border border-default bg-surface px-2.5 text-sm text-primary placeholder:text-tertiary transition-colors duration-150 ease-out focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-50';

/** A dropdown: the input look plus room on the right for the chevron (globals.css, `select`). */
export const SELECT_CLASS = `${INPUT_CLASS} pr-9`;

export function StepHeader({ title, sub }: { readonly title: string; readonly sub: string }) {
  return (
    <header className="grid gap-1">
      <h1 className="text-xl font-bold tracking-tight text-primary">{title}</h1>
      <p className="text-small text-tertiary">{sub}</p>
    </header>
  );
}

/**
 * A label above, the control, then an optional helper line and an inline error. `info` sits next
 * to the label, for an info icon with a short explanation.
 */
export function Field({
  id,
  label,
  hint,
  error,
  info,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
  readonly info?: ReactNode;
  readonly children: ReactNode;
}) {
  const labelNode = (
    <label htmlFor={id} className="text-xs font-medium text-secondary">
      {label}
    </label>
  );
  return (
    <div className="grid gap-1.5">
      {info === undefined ? (
        labelNode
      ) : (
        <div className="flex items-center gap-1">
          {labelNode}
          {info}
        </div>
      )}
      {children}
      {hint === undefined ? null : <p className="text-xs text-tertiary">{hint}</p>}
      {error === undefined ? null : (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextInput({
  invalid,
  className,
  ...input
}: { readonly invalid?: boolean } & ComponentProps<'input'>) {
  return (
    <input
      type="text"
      aria-invalid={invalid === true ? true : undefined}
      aria-describedby={
        invalid === true && input.id !== undefined ? `${input.id}-error` : undefined
      }
      className={cn(INPUT_CLASS, invalid === true && 'border-danger/60', className)}
      {...input}
    />
  );
}

/** A two-state chip button (a licence toggle, for example). */
export function Toggle({
  pressed,
  onToggle,
  children,
}: {
  readonly pressed: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onToggle}
      className={cn(
        'h-7 rounded-sm border px-2.5 text-small font-medium transition-colors duration-150 ease-out',
        pressed
          ? 'border-accent bg-accent-muted text-accent-text'
          : 'border-default bg-surface text-secondary hover:bg-elevated hover:text-primary',
      )}
    >
      {children}
    </button>
  );
}
