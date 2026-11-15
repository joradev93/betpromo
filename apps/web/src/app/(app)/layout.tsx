import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell.tsx';
import { DesktopOnly } from '@/components/shell/desktop-only.tsx';

/**
 * Every app screen sits in the shell, and below 1280px wide the desktop-only message replaces it.
 * `banner` is the @banner parallel route: the sub-header banner is app-wide state (for example the
 * product-mix re-scan warning), so it is chosen here, not by a page.
 */
export default function AppLayout({
  children,
  banner,
}: {
  readonly children: ReactNode;
  readonly banner: ReactNode;
}) {
  return (
    <DesktopOnly>
      <AppShell projectName="Northbet" avatarInitials="NB" unread banner={banner}>
        {children}
      </AppShell>
    </DesktopOnly>
  );
}
