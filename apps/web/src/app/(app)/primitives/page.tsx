import type { Metadata } from 'next';
import { awaitDelay } from '@/lib/delay.ts';
import { PrimitivesDemo } from './primitives-demo.tsx';

export const metadata: Metadata = { title: 'Design system — BetPromoAI' };

/**
 * Review route for S10a: every honesty primitive and design-system component in every state,
 * for review and for e2e. Not a product screen.
 *
 * `?delay=<ms>` (at most 3000, see `awaitDelay`) lets the loading state be observed.
 */
export default async function PrimitivesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Design system</h1>
        <p className="text-small text-tertiary">
          Every honesty primitive and component in every state, for review and for end-to-end tests.
        </p>
      </header>
      <PrimitivesDemo />
    </div>
  );
}
