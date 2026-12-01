'use client';

import { MVP_PRODUCTS, PRODUCTS, type Product } from '@betpromo/domain';
import { useState, useTransition } from 'react';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { cn } from '@/lib/cn.ts';
import { productsLine } from '@/onboarding/products-line.ts';
import { saveProductsAction } from './actions.ts';
import { PRODUCT_LABEL, PRODUCTS_REQUIRED, SAVE, SAVED, SAVING } from './copy.ts';

const selectable = (p: Product): boolean => (MVP_PRODUCTS as readonly Product[]).includes(p);

/** Adds or removes `product`, keeping the catalogue's order. */
export function toggle(products: readonly Product[], product: Product): Product[] {
  return products.includes(product)
    ? products.filter((p) => p !== product)
    : MVP_PRODUCTS.filter((p) => p === product || products.includes(p));
}

const same = (a: readonly Product[], b: readonly Product[]): boolean =>
  a.length === b.length && a.every((p) => b.includes(p));

/**
 * The product mix after setup (spec stage 02), as onboarding step 1 shows it: the MVP products
 * can be chosen, the others are disabled with a "soon" badge. Save is enabled only for a change
 * with at least one product. The saved state comes back from the server with the page.
 */
export function ProductsForm({ saved }: { readonly saved: readonly Product[] }) {
  const [products, setProducts] = useState<readonly Product[]>(saved);
  const [message, setMessage] = useState<{ text: string; error: boolean } | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const changed = !same(products, saved);
  const empty = products.length === 0;

  const save = (): void => {
    startTransition(async () => {
      const result = await saveProductsAction(products);
      setMessage(result.ok ? { text: SAVED, error: false } : { text: result.message, error: true });
    });
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="sr-only">Products</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {PRODUCTS.map((product) => {
            const id = `settings-product-${product}`;
            if (!selectable(product)) {
              return (
                <SoonBadge key={product}>
                  <label
                    htmlFor={id}
                    className="inline-flex items-center gap-2 text-sm text-secondary"
                  >
                    <input id={id} type="checkbox" disabled className="size-3.5 accent-accent" />
                    {PRODUCT_LABEL[product]}
                  </label>
                </SoonBadge>
              );
            }
            return (
              <label
                key={product}
                htmlFor={id}
                className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary"
              >
                <input
                  id={id}
                  type="checkbox"
                  checked={products.includes(product)}
                  disabled={pending}
                  onChange={() => {
                    setProducts((p) => toggle(p, product));
                    setMessage(undefined);
                  }}
                  className="size-3.5 accent-accent"
                />
                {PRODUCT_LABEL[product]}
              </label>
            );
          })}
        </div>
        <p aria-live="polite" className={cn('text-xs', empty ? 'text-danger' : 'text-tertiary')}>
          {empty ? PRODUCTS_REQUIRED : productsLine(products)}
        </p>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          size="sm"
          disabled={!changed || empty || pending}
          data-testid="save-products"
        >
          {pending ? SAVING : SAVE}
        </Button>
        {message === undefined ? null : (
          <p
            role={message.error ? 'alert' : 'status'}
            className={cn('text-xs', message.error ? 'text-danger' : 'text-secondary')}
          >
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
