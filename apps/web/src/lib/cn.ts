import { type ClassValue, clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge only knows Tailwind's default theme. A custom font size such as `text-small`
 * (globals.css `--text-small`) would otherwise be read as a text colour and remove a real colour
 * class next to it: a small primary button lost `text-on-accent` and showed dark text.
 */
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ['small'] } },
});

/** Joins class names; later Tailwind classes win over earlier conflicting ones. */
export function cn(...classes: ClassValue[]): string {
  return twMerge(clsx(classes));
}
