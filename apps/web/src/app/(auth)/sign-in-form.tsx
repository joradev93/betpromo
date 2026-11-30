'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { type AuthFormState, signInAction } from './actions.ts';
import { AuthField } from './auth-field.tsx';
import { LOG_IN } from './copy.ts';

export function SignInForm() {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signInAction, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold text-primary">{LOG_IN}</h1>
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
    </form>
  );
}
