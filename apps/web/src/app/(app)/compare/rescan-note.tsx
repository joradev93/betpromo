import type { Product, Vertical } from '@betpromo/domain';
import { activeVerticals } from '@betpromo/domain';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button.tsx';
import { STATUS_BORDER_CLASS } from '@/design/semantics.ts';
import { cn } from '@/lib/cn.ts';
import { RESCAN_ALL, rescanTableLine } from '../settings/copy.ts';

/** The added product whose verticals include `vertical`; `multi` belongs to none. */
export function productFor(vertical: Vertical, products: readonly Product[]): Product | undefined {
  if (vertical === 'multi') return undefined;
  return products.find((p) => activeVerticals([p]).has(vertical));
}

/**
 * The re-scan warning inline on /compare (spec stage 02: "comparison views for the new vertical
 * show the same warning inline"). Not dismissible: it goes when the re-scan has run.
 */
export function RescanNote({ product }: { readonly product: Product }) {
  return (
    <div
      role="note"
      data-testid="compare-rescan-note"
      className={cn(
        'flex items-center gap-3 rounded-sm border-l-2 bg-canvas px-3 py-2 text-small',
        STATUS_BORDER_CLASS.warning,
      )}
    >
      <p className="min-w-0 flex-1 text-secondary">{rescanTableLine(product)}</p>
      <Link href="/scan?start=1" className={buttonVariants({ variant: 'secondary', size: 'xs' })}>
        {RESCAN_ALL}
      </Link>
    </div>
  );
}
