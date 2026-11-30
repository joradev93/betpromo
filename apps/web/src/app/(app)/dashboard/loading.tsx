import { Skeleton } from '@/components/ui/skeleton.tsx';

/**
 * Page load shows skeletons in the shape of the dashboard, never a spinner (design brief §7):
 * the header, five KPI cards, the competitor table and, below it, the activity panel.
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
      <div className="grid grid-cols-5 gap-3">
        {['promos', 'tracked', 'gaps', 'flags', 'changes'].map((k) => (
          <div key={k} className="grid gap-3 rounded-md border border-subtle bg-surface p-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-7 w-12" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 rounded-md border border-subtle bg-surface p-5">
        <Skeleton className="h-10 w-full" />
        {['a', 'b', 'c'].map((k) => (
          <Skeleton key={k} className="h-11 w-full" />
        ))}
      </div>
      <div className="grid gap-3 rounded-md border border-subtle bg-surface p-4">
        <Skeleton className="h-3 w-16" />
        {['a', 'b', 'c', 'd'].map((k) => (
          <Skeleton key={k} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
