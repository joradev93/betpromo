import type { ReactNode } from 'react';
import { DesktopOnly } from '@/components/shell/desktop-only.tsx';

export const dynamic = 'force-dynamic';

/** Sign-up and log-in: a centred card, no app shell. */
export default function AuthLayout({ children }: { readonly children: ReactNode }) {
  return (
    <DesktopOnly>
      <main className="flex min-h-screen items-center justify-center bg-canvas p-8">
        <div className="w-full max-w-[400px] rounded-lg border border-default bg-surface p-6">
          {children}
        </div>
      </main>
    </DesktopOnly>
  );
}
