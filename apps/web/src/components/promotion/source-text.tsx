'use client';

import { useId, useState } from 'react';
import { cn } from '@/lib/cn.ts';

/** Longer than this (lines or characters) starts folded, with "Show more" (owner, 2026-12-01). */
export const FOLD_LINES = 6;
export const FOLD_CHARS = 420;

export function isLongText(text: string): boolean {
  return text.split('\n').length > FOLD_LINES || text.length > FOLD_CHARS;
}

/**
 * The verbatim source text of a promotion. A long text starts folded to its first lines, with a
 * "Show more" button that opens all of it (and "Show less" to fold it again). Folding only hides
 * the rest visually: the whole text is always in the page.
 */
export function SourceText({ text }: { readonly text: string }) {
  const long = isLongText(text);
  const [open, setOpen] = useState(false);
  const id = useId();
  const folded = long && !open;
  return (
    <div className="grid gap-2">
      <p
        id={id}
        data-source-text={folded ? 'folded' : 'open'}
        className={cn(
          'whitespace-pre-wrap rounded-sm bg-canvas p-4 text-sm leading-relaxed text-secondary',
          folded && 'line-clamp-6',
        )}
      >
        {text}
      </p>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          data-source-toggle=""
          onClick={() => setOpen((was) => !was)}
          className="w-fit text-sm font-medium text-accent-text hover:underline"
        >
          {open ? 'Show less' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}
