import { describe, expect, it } from 'vitest';
import { uiSources } from './ui-source.ts';

/**
 * Skeletons, never a spinner on page load; a spinner only inside a submitting button
 * (design brief §7, S10a). The spinner component is therefore used by the button alone.
 */
const SPINNER_IMPORT = /from\s+['"][^'"]*\/spinner(?:\.tsx)?['"]/;

/**
 * A turning loader may mark a step that is running now (owner decision C5, 2026-12-01,
 * docs/decisions.md "The run log turns a loader"): the scan run log on the step being read, and
 * the chat chain-of-thought on its active step. It marks running work, never a page or a whole
 * component that is loading (skeletons stay for those), and carries no `data-spinner`.
 */
const RUNNING_STEP_LOADER: ReadonlySet<string> = new Set([
  'apps/web/src/app/(app)/scan/capture-view.tsx',
  'apps/web/src/app/(app)/scan/run-view.tsx',
  'apps/web/src/components/ai-elements/loader.tsx',
  'apps/web/src/components/ai-elements/chain-of-thought.tsx',
]);

describe('spinner use', () => {
  it('detects an import of the spinner (the pattern is not vacuous)', () => {
    expect(SPINNER_IMPORT.test("import { Spinner } from './spinner.tsx';")).toBe(true);
    expect(SPINNER_IMPORT.test("import { Spinner } from '@/components/ui/spinner';")).toBe(true);
    expect(SPINNER_IMPORT.test("import { Button } from './button.tsx';")).toBe(false);
  });

  it("no other file spins an icon or uses a lucide loader (shadcn's loading snippet)", () => {
    const SPINNING = /animate-spin|\bLoader(?:Circle|Pinwheel|2)?\b/;
    expect(SPINNING.test('<Loader2 className="animate-spin" />')).toBe(true);
    const offenders = uiSources()
      .filter((s) => s.path !== 'apps/web/src/components/ui/spinner.tsx')
      .filter((s) => !RUNNING_STEP_LOADER.has(s.path))
      .filter((s) => SPINNING.test(s.text))
      .map((s) => s.path);
    expect(offenders).toEqual([]);
  });

  it('every file allowed a running-step loader exists (the exceptions do not go stale)', () => {
    const paths = new Set(uiSources().map((s) => s.path));
    expect([...RUNNING_STEP_LOADER].filter((p) => !paths.has(p))).toEqual([]);
  });

  it('only the button imports the spinner', () => {
    const importers = uiSources()
      .filter((s) => SPINNER_IMPORT.test(s.text))
      .map((s) => s.path);
    expect(importers).toEqual(['apps/web/src/components/ui/button.tsx']);
  });
});
