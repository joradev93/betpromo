import { Skeleton } from '@/components/ui/skeleton.tsx';
import { cn } from '@/lib/cn.ts';
import { COMPLIANCE_REVIEW } from '@/lib/features.ts';

/** The KPI cards, as the strip shows them: no Flags while the compliance review is off. */
const KPIS = COMPLIANCE_REVIEW
  ? ['promos', 'tracked', 'gaps', 'flags', 'changes']
  : ['promos', 'tracked', 'gaps', 'changes'];

/**
 * Page load shows skeletons in the shape of the dashboard, never a spinner (design brief §7):
 * the header, the KPI cards, the competitor table and, below it, the activity panel.
 */
export default function DashboardLoading() {
  return (
    <div className="grid gap-6" data-testid="dashboard-loading">
      <div className="flex items-end justify-between gap-4">
        <div className="grid gap-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-64" />
        </div>
        <Skeleton className="h-4 w-24" />
      </div>
      <div className={cn('grid gap-3', KPIS.length === 5 ? 'grid-cols-5' : 'grid-cols-4')}>
        {KPIS.map((k) => (
          <div key={k} className="grid gap-3 rounded-md bg-surface shadow-card p-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-12" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 rounded-md bg-surface shadow-card p-5">
        <Skeleton className="h-10 w-full" />
        {['a', 'b', 'c'].map((k) => (
          <Skeleton key={k} className="h-11 w-full" />
        ))}
      </div>
      <div className="grid gap-3 rounded-md bg-surface shadow-card p-4">
        <Skeleton className="h-3 w-16" />
        {['a', 'b', 'c', 'd'].map((k) => (
          <Skeleton key={k} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
