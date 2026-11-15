import { LoaderCircle } from 'lucide-react';

/**
 * The only spinner in the app, and it lives inside a submitting button (design brief §7:
 * "Never a spinner on page load. Spinner only inside a submitting button"). Page loads use
 * skeletons. tests/guards/ui-spinner.unit.test.ts keeps every other importer out.
 */
export function Spinner() {
  return <LoaderCircle data-spinner="" aria-hidden="true" className="size-3.5 animate-spin" />;
}
