import type { ComponentProps } from 'react';

/** A labelled input with an inline error line, for the two auth forms. */
export function AuthField({
  label,
  error,
  hint,
  ...input
}: {
  readonly label: string;
  readonly error?: string | undefined;
  readonly hint?: string;
} & ComponentProps<'input'>) {
  const id = `auth-${input.name}`;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-medium text-secondary">
        {label}
      </label>
      <input
        id={id}
        required
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : `${id}-error`}
        className="h-8 rounded-sm border border-default bg-surface px-2.5 text-sm text-primary transition-colors duration-150 ease-out focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent"
        {...input}
      />
      {hint === undefined ? null : <p className="text-xs text-tertiary">{hint}</p>}
      {error === undefined ? null : (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
