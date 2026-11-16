import type { Metadata } from 'next';
import { ExtensionStatus } from './extension-status.tsx';

export const metadata: Metadata = { title: 'Browser extension — BetPromoAI' };

/**
 * Install guide and live detection of the browser extension (S07, owner decision D10). The full
 * onboarding step is S10d; this page is the minimal path for the unpacked install (gate G4).
 */
export default function ExtensionPage() {
  return (
    <div className="grid max-w-3xl gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Browser extension</h1>
        <p className="text-small text-tertiary">
          The extension reads a competitor&apos;s promotions page once, in your own Chrome, and
          learns how to reach every promotion. After that, BetPromoAI reads the site overnight
          without it.
        </p>
      </header>
      <ExtensionStatus />
    </div>
  );
}
