import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { PATHNAME_HEADER, accessFor } from '@/auth/access.ts';
import { SESSION_COOKIE } from '@/auth/session.ts';
import { AppShell } from '@/components/shell/app-shell.tsx';
import { DesktopOnly } from '@/components/shell/desktop-only.tsx';
import { SIDEBAR_COOKIE } from '@/components/shell/sidebar.tsx';
import { dbPool } from '@/lib/db.ts';
import { initialsOf } from '@/lib/initials.ts';

export const dynamic = 'force-dynamic';

const FALLBACK_PROJECT_NAME = 'BetPromoAI';

/**
 * Every app screen sits in the shell, and below 1280px wide the desktop-only message replaces it.
 * The project name and avatar initials come from the workspace; with none, the product name shows.
 * `banner` is the @banner parallel route: the sub-header banner is app-wide state (for example the
 * product-mix re-scan warning), so it is chosen here, not by a page.
 *
 * Access (spec §5.6) is checked here as well as in `proxy.ts`: the proxy decides every request,
 * and this is the second line. The proxy passes the pathname on in a request header; without it
 * (a request the proxy did not see) the path is empty, which only a session with a workspace may open.
 */
export default async function AppLayout({
  children,
  banner,
}: {
  readonly children: ReactNode;
  readonly banner: ReactNode;
}) {
  const path = (await headers()).get(PATHNAME_HEADER) ?? '';
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const client = await dbPool().connect();
  let access;
  try {
    access = await accessFor(client, { path, token, now: new Date() });
  } finally {
    client.release();
  }
  if (access.route !== 'allow' && 'redirect' in access.route) redirect(access.route.redirect);
  const { workspace } = access;
  const projectName = workspace?.name ?? FALLBACK_PROJECT_NAME;
  return (
    <DesktopOnly>
      <AppShell
        projectName={projectName}
        avatarInitials={initialsOf(projectName)}
        // No alerts exist until S12 builds them: nothing can be unread.
        unread={false}
        banner={banner}
        initialCollapsed={(await cookies()).get(SIDEBAR_COOKIE)?.value === 'collapsed'}
      >
        {children}
      </AppShell>
    </DesktopOnly>
  );
}
