'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { type AuthFormState, signUpAction } from './actions.ts';
import { AuthField } from './auth-field.tsx';
import { keepValuesOnSubmit } from './keep-values.ts';
import {
  CLOSED_MESSAGE,
  EMAIL_HINT,
  LOG_IN,
  SIGN_UP_SUBMIT,
  SIGN_UP_SWITCH,
  SIGN_UP_TITLE,
} from './copy.ts';

export function SignUpForm({ closed }: { readonly closed: boolean }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signUpAction, undefined);
  if (closed) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-lg font-bold text-primary">{CLOSED_MESSAGE}</h1>
        <Link href="/sign-in" className="text-sm text-accent-text hover:underline">
          {LOG_IN}
        </Link>
      </div>
    );
  }
  const errorFor = (name: 'email' | 'password' | 'confirm'): string | undefined =>
    state?.field === name ? state.error : undefined;
  return (
    <form onSubmit={keepValuesOnSubmit(action)} className="flex flex-col gap-4">
      <h1 className="text-lg font-bold text-primary">{SIGN_UP_TITLE}</h1>
      <AuthField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state?.email}
        hint={EMAIL_HINT}
        error={errorFor('email')}
      />
      <AuthField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={10}
        error={errorFor('password')}
      />
      <AuthField
        label="Confirm password"
        name="confirm"
        type="password"
        autoComplete="new-password"
        error={errorFor('confirm')}
      />
      {state !== undefined && state.field === undefined ? (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" submitting={pending} disabled={pending}>
        {SIGN_UP_SUBMIT}
      </Button>
      <p className="text-small text-secondary">
        {SIGN_UP_SWITCH}{' '}
        <Link href="/sign-in" className="text-accent-text hover:underline">
          {LOG_IN}
        </Link>
      </p>
    </form>
  );
}
