import { Skeleton } from '@/components/ui/skeleton.tsx';
import { COMPLIANCE_REVIEW } from '@/lib/features.ts';

/**
 * Page load shows skeletons in the shape of the flag list, never a spinner (design brief §7).
 * While the review is switched off, the shape of the one "coming soon" card.
 */
export default function ComplianceLoading() {
  const cards = COMPLIANCE_REVIEW ? ['a', 'b', 'c'] : ['a'];
  return (
    <div className="grid gap-6" data-testid="compliance-loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96" />
      </div>
      {cards.map((k) => (
        <div key={k} className="grid gap-3 rounded-md bg-surface shadow-card p-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}
