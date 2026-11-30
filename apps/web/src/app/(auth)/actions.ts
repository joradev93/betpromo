'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { logIn, signUp } from '@/auth/accounts.ts';
import { landingFor } from '@/auth/current.ts';
import { SESSION_COOKIE, createSession, deleteSession } from '@/auth/session.ts';
import { dbPool } from '@/lib/db.ts';
import { SIGN_IN_ERROR } from './copy.ts';

export type AuthFormState =
  | {
      readonly error: string;
      readonly field?: 'email' | 'password' | 'confirm';
      readonly email: string;
    }
  | undefined;

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

async function isHttps(): Promise<boolean> {
  const h = await headers();
  return (h.get('x-forwarded-proto') ?? '').split(',')[0]?.trim() === 'https';
}

async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: await isHttps(),
    path: '/',
    expires: expiresAt,
  });
}

/** Starts a session for the user and returns where they go next. */
async function startSession(userId: string): Promise<string> {
  const client = await dbPool().connect();
  try {
    const now = new Date();
    const { token, expiresAt } = await createSession(client, userId, now);
    await setSessionCookie(token, expiresAt);
    return (await landingFor(client, token, now)) ?? '/onboarding';
  } finally {
    client.release();
  }
}

export async function signUpAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const input = {
    email: field(formData, 'email'),
    password: field(formData, 'password'),
    confirm: field(formData, 'confirm'),
  };
  const client = await dbPool().connect();
  let result;
  try {
    result = await signUp(client, input, new Date());
  } finally {
    client.release();
  }
  if (!result.ok) {
    return result.reason === 'closed'
      ? { error: result.message, email: input.email }
      : { error: result.message, field: result.field, email: input.email };
  }
  redirect(await startSession(result.userId));
}

export async function signInAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = field(formData, 'email');
  const client = await dbPool().connect();
  let user;
  try {
    user = await logIn(client, email, field(formData, 'password'));
  } finally {
    client.release();
  }
  if (user === undefined) return { error: SIGN_IN_ERROR, email };
  redirect(await startSession(user.userId));
}

/** Deletes the session row and the cookie, then goes to the log-in screen. */
export async function logOutAction(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token !== undefined) {
    const client = await dbPool().connect();
    try {
      await deleteSession(client, token);
    } finally {
      client.release();
    }
  }
  jar.delete(SESSION_COOKIE);
  redirect('/sign-in');
}
