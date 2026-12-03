'use client';

import { Info } from 'lucide-react';
import { Tooltip as TooltipPrimitive } from 'radix-ui';

/**
 * A small info icon with a short explanation in a tooltip (owner request, 2026-12-01). It is a
 * real button, so the tooltip opens on hover and on keyboard focus, and its text is the button's
 * description for screen readers. Same tokens as the other floating surfaces: white, the default
 * border and the one card shadow, no blur.
 */
export function InfoTip({ label, text }: { readonly label: string; readonly text: string }) {
  return (
    <TooltipPrimitive.Provider delayDuration={150}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>
          <button
            type="button"
            aria-label={`About ${label}`}
            data-info-tip
            className="inline-flex size-4 items-center justify-center rounded-sm text-tertiary transition-colors duration-150 ease-out hover:text-accent-text"
          >
            <Info className="size-3.5" aria-hidden="true" />
          </button>
        </TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side="top"
            sideOffset={6}
            // Near a panel's edge the tip moves inside the window instead of being cut (user test 7).
            collisionPadding={12}
            className="z-50 max-w-64 rounded-sm border border-default bg-surface px-2.5 py-1.5 text-xs text-secondary shadow-card"
          >
            {text}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
