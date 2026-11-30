import { Eye, EyeOff } from 'lucide-react';
import { type ComponentProps, useState } from 'react';
import { HIDE_PASSWORD, SHOW_PASSWORD } from './copy.ts';

/**
 * A labelled input with an inline error line, for the two auth forms. A password field gets a
 * show/hide toggle, so the operator can check what was typed.
 */
export function AuthField({
  label,
  error,
  hint,
  type,
  ...input
}: {
  readonly label: string;
  readonly error?: string | undefined;
  readonly hint?: string;
} & ComponentProps<'input'>) {
  const id = `auth-${input.name}`;
  const isPassword = type === 'password';
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-small font-medium text-secondary">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          required
          type={isPassword && shown ? 'text' : type}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : `${id}-error`}
          className={`h-9 w-full rounded-sm border border-default bg-surface px-2.5 text-sm text-primary transition-colors duration-150 ease-out focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-focus ${isPassword ? 'pr-9' : ''}`}
          {...input}
        />
        {isPassword ? (
          <button
            type="button"
            aria-label={`${shown ? HIDE_PASSWORD : SHOW_PASSWORD}: ${label}`}
            aria-pressed={shown}
            aria-controls={id}
            onClick={() => setShown((s) => !s)}
            className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-tertiary transition-colors duration-150 ease-out hover:text-primary"
          >
            {shown ? (
              <EyeOff className="size-3.5" aria-hidden="true" />
            ) : (
              <Eye className="size-3.5" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>
      {hint === undefined ? null : <p className="text-xs text-tertiary">{hint}</p>}
      {error === undefined ? null : (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
