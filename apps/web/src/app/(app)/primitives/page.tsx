import type { Metadata } from 'next';
import { PrimitivesDemo } from './primitives-demo.tsx';

export const metadata: Metadata = { title: 'Design system — BetPromoAI' };

/**
 * Review route for S10a: every honesty primitive and design-system component in every state,
 * for review and for e2e. Not a product screen.
 *
 * `?delay=<ms>` (at most 3000) waits before rendering so the loading state can be observed
 * (plan ruling R9).
 */
export default async function PrimitivesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  const { delay } = await searchParams;
  const ms = Number(delay);
  if (ms > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(ms, 3000)));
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
