'use client';

import { type ReactNode, useSyncExternalStore } from 'react';

/** Design brief §8: desktop only, min-width 1280. Below it, this message — no half-responsive layout. */
export const DESKTOP_ONLY_MESSAGE =
  'BetPromoAI is built for desktop. Open on a larger screen to continue.';

const WIDE = '(min-width: 1280px)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/**
 * The server cannot know the width, so the first paint is chosen by CSS (both views are in the
 * HTML, one hidden). After hydration a narrow window unmounts the app entirely, so nothing in it
 * runs — no shortcuts, no effects, no data loading — until the window is wide enough again.
 */
export function DesktopOnly({ children }: { readonly children: ReactNode }) {
  const wide = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
  return (
    <>
      <div
        data-desktop-only-message=""
        className="flex min-h-screen items-center justify-center p-8 text-sm text-secondary min-[1280px]:hidden"
      >
        {DESKTOP_ONLY_MESSAGE}
      </div>
      {wide ? (
        <div data-desktop-app="" className="hidden min-[1280px]:block">
          {children}
        </div>
      ) : null}
    </>
  );
}
