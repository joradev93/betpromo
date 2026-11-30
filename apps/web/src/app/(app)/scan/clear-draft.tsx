'use client';

import { useEffect } from 'react';
import { clearDraft } from '@/onboarding/draft.ts';

/**
 * Removes the onboarding draft from this browser. The capture screen only exists once the
 * workspace does, so any draft still stored is stale: a safety net behind the wizard, which
 * clears it before create (S10d spec §5.2, "Cleared after a successful create").
 */
export function ClearOnboardingDraft() {
  useEffect(() => {
    clearDraft(window.localStorage);
  }, []);
  return null;
}
