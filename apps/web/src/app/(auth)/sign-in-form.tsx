'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { type AuthFormState, signInAction } from './actions.ts';
import { AuthField } from './auth-field.tsx';
import { keepValuesOnSubmit } from './keep-values.ts';
import { LOG_IN, SIGN_IN_SWITCH, SIGN_UP_LINK } from './copy.ts';

export function SignInForm({ signUpOpen }: { readonly signUpOpen: boolean }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signInAction, undefined);
  return (
    <form onSubmit={keepValuesOnSubmit(action)} className="flex flex-col gap-4">
      <h1 className="text-lg font-bold text-primary">{LOG_IN}</h1>
      <AuthField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state?.email}
      />
      <AuthField label="Password" name="password" type="password" autoComplete="current-password" />
      {state === undefined ? null : (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" submitting={pending} disabled={pending}>
        {LOG_IN}
      </Button>
      {signUpOpen ? (
        <p className="text-small text-secondary">
          {SIGN_IN_SWITCH}{' '}
          <Link href="/sign-up" className="text-accent-text hover:underline">
            {SIGN_UP_LINK}
          </Link>
        </p>
      ) : null}
    </form>
  );
}
