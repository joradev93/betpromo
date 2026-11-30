import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { logOutAction } from '@/app/(auth)/actions.ts';
import { accessFor } from '@/auth/access.ts';
import { SESSION_COOKIE } from '@/auth/session.ts';
import { DesktopOnly } from '@/components/shell/desktop-only.tsx';
import { dbPool } from '@/lib/db.ts';
import { LOG_OUT } from './onboarding/copy.ts';

export const dynamic = 'force-dynamic';

/**
 * Onboarding has no project yet: a top bar with the product name and Log out, no sidebar.
 * Access (spec §5.6) is decided by `proxy.ts`; this is the second check, as in the (app) layout:
 * no session goes to /sign-in, and a session with a workspace goes to /dashboard.
 */
export default async function OnboardingLayout({ children }: { readonly children: ReactNode }) {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const client = await dbPool().connect();
  let access;
  try {
    access = await accessFor(client, { path: '/onboarding', token, now: new Date() });
  } finally {
    client.release();
  }
  if (access.route !== 'allow' && 'redirect' in access.route) redirect(access.route.redirect);
  return (
    <DesktopOnly>
      <div className="flex min-h-screen flex-col bg-canvas">
        <header className="flex h-12 shrink-0 items-center border-b border-subtle px-4">
          <span className="text-sm font-semibold tracking-tight text-primary">BetPromoAI</span>
          <form action={logOutAction} className="ml-auto">
            <button
              type="submit"
              className="inline-flex h-7 items-center rounded-sm px-2.5 text-small text-secondary transition-colors duration-150 ease-out hover:bg-elevated hover:text-primary"
            >
              {LOG_OUT}
            </button>
          </form>
        </header>
        <main className="mx-auto w-full max-w-2xl px-8 py-12">{children}</main>
      </div>
    </DesktopOnly>
  );
}
