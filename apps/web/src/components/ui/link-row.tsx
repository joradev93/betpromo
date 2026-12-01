'use client';

import type { ComponentProps, MouseEvent } from 'react';
import { cn } from '@/lib/cn.ts';

/**
 * A table row that opens `href` when clicked anywhere on it. The row must hold a real link to
 * `href` in one of its cells: it serves keyboard and screen-reader users, and a click elsewhere on
 * the row is passed to it. A click on any link or button inside the row is left to that element.
 * Cmd/Ctrl-click opens a new tab, as a link would.
 */
export function LinkRow({
  href,
  className,
  children,
  ...props
}: ComponentProps<'tr'> & { readonly href: string }) {
  const onClick = (e: MouseEvent<HTMLTableRowElement>) => {
    if (e.target instanceof Element && e.target.closest('a, button') !== null) return;
    if (e.metaKey || e.ctrlKey) {
      window.open(href, '_blank', 'noopener');
      return;
    }
    // The row's own link does the navigation, so it stays a client-side route change.
    e.currentTarget.querySelector<HTMLAnchorElement>(`a[href="${CSS.escape(href)}"]`)?.click();
  };
  return (
    <tr
      data-href={href}
      onClick={onClick}
      className={cn('cursor-pointer transition-colors duration-150 ease-out', className)}
      {...props}
    >
      {children}
    </tr>
  );
}
