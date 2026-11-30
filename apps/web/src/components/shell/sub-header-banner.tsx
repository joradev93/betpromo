'use client';

import { XIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { type Status, STATUS_BORDER_CLASS } from '@/design/semantics.ts';
import { cn } from '@/lib/cn.ts';
import { bannerCookieName } from './banner-cookie.ts';

/**
 * The sub-header banner slot (design brief §6): directly beneath the top bar, one line with a
 * semantic left border, one inline action and a close control. Dismissed for the browser session
 * only — it returns until the issue is resolved (spec stage 02: the re-scan warning). The
 * dismissal is a session cookie the server reads (`isBannerDismissed`), so a dismissed banner is
 * not in the HTML and never flashes back on reload. Banners are app-wide state: they come from the
 * `@banner` parallel route of the app layout, never from a page.
 */
export function SubHeaderBanner({
  id,
  tone,
  initiallyDismissed,
  children,
  action,
}: {
  readonly id: string;
  readonly tone: Status;
  readonly initiallyDismissed: boolean;
  readonly children: ReactNode;
  readonly action: ReactNode;
}) {
  const [dismissed, setDismissed] = useState(initiallyDismissed);
  if (dismissed) return null;
  return (
    <div
      role="region"
      aria-label="Notice"
      className={cn(
        'mx-6 mt-2 flex h-10 shrink-0 items-center gap-3 rounded-md border-l-2 bg-surface px-4 text-sm shadow-card',
        STATUS_BORDER_CLASS[tone],
      )}
    >
      <p className="min-w-0 flex-1 truncate text-secondary">{children}</p>
      {action}
      <button
        type="button"
        aria-label="Dismiss for this session"
        onClick={() => {
          setDismissed(true);
          document.cookie = `${bannerCookieName(id)}=dismissed; path=/; SameSite=Lax`;
        }}
        className="inline-flex size-6 items-center justify-center rounded-sm text-tertiary transition-colors duration-150 ease-out hover:bg-elevated hover:text-primary"
      >
        <XIcon className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
