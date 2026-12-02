'use client';

import { useId, useState } from 'react';
import { cn } from '@/lib/cn.ts';

/** Longer than this (lines or characters) starts folded, with "Show more" (owner, 2026-12-01). */
export const FOLD_LINES = 6;
export const FOLD_CHARS = 420;

export function isLongText(text: string): boolean {
  return text.split('\n').length > FOLD_LINES || text.length > FOLD_CHARS;
}

/** A reader marker for an image with no words: "[image file: x.webp]" or "[image]". */
const IMAGE_MARKER = /\[image(?: file: [^\]]*)?\]/g;

/**
 * The source text as shown: image markers that carry no words are left out (a line holding only
 * one is dropped), and a site's "[email protected]" says the address was hidden. An image with alt text ("[image: ...]") keeps its words. Display only: the
 * stored raw_text is never changed.
 */
/** What some sites show instead of an email address they hide from robots. */
const HIDDEN_EMAIL = /\[email\u00a0?\s?protected\]/gi;

export function shownText(text: string): string {
  return text
    .replace(HIDDEN_EMAIL, '(email address hidden on the site)')
    .split('\n')
    .flatMap((line) => {
      const out = line.replace(IMAGE_MARKER, '');
      if (out === line) return [line];
      const tidied = out.replace(/[ \t]{2,}/g, ' ').trim();
      return tidied === '' ? [] : [tidied];
    })
    .join('\n');
}

/**
 * The verbatim source text of a promotion. A long text starts folded to its first lines, with a
 * "Show more" button that opens all of it (and "Show less" to fold it again). Folding only hides
 * the rest visually: the whole text is always in the page.
 */
export function SourceText({ text: stored }: { readonly text: string }) {
  const text = shownText(stored);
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
