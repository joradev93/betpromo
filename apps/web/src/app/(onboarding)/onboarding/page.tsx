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
  readonly searchParams: Promise<{ readonly step?: string | string[] }>;
}) {
  const { step } = await searchParams;
  return <Wizard limit={defaultCompetitorLimit()} requestedStep={parseStep(step)} />;
}
