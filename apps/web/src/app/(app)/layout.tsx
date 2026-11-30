import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell.tsx';
import { DesktopOnly } from '@/components/shell/desktop-only.tsx';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { initialsOf } from '@/lib/initials.ts';

export const dynamic = 'force-dynamic';

const FALLBACK_PROJECT_NAME = 'BetPromoAI';

/**
 * Every app screen sits in the shell, and below 1280px wide the desktop-only message replaces it.
 * The project name and avatar initials come from the workspace; with none, the product name shows.
 * `banner` is the @banner parallel route: the sub-header banner is app-wide state (for example the
 * product-mix re-scan warning), so it is chosen here, not by a page.
 */
export default async function AppLayout({
  children,
  banner,
}: {
  readonly children: ReactNode;
  readonly banner: ReactNode;
}) {
  const client = await dbPool().connect();
  let workspace;
  try {
    workspace = await loadWorkspace(client);
  } finally {
    client.release();
  }
  const projectName = workspace?.name ?? FALLBACK_PROJECT_NAME;
  return (
    <DesktopOnly>
      <AppShell
        projectName={projectName}
        avatarInitials={initialsOf(projectName)}
        // No alerts exist until S12 builds them: nothing can be unread.
        unread={false}
        banner={banner}
      >
        {children}
      </AppShell>
    </DesktopOnly>
  );
}
