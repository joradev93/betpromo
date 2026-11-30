import type { Metadata } from 'next';
import { defaultCompetitorLimit } from '@/data/config.ts';
import { parseStep } from './steps.ts';
import { Wizard } from './wizard.tsx';

export const metadata: Metadata = { title: 'Set up your workspace — BetPromoAI' };

/**
 * Onboarding, steps 1–5 (S10d spec §5.2). The step is in the address (`?step=N`) so Back and
 * Forward work. No workspace exists yet, so the competitor limit is the configured default.
 */
export default async function OnboardingPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly step?: string | string[];
    readonly review?: string | string[];
  }>;
}) {
  const { step, review } = await searchParams;
  // `review=1`: the operator opened this step with Edit on Review, so Continue goes back there.
  return (
    <Wizard
      limit={defaultCompetitorLimit()}
      requestedStep={parseStep(step)}
      fromReview={review === '1'}
    />
  );
}
