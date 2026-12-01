import { Skeleton } from '@/components/ui/skeleton.tsx';

/** Page load shows skeletons in the shape of the two columns, never a spinner. */
export default function GeneratedPromotionLoading() {
  return (
    <div className="grid gap-6" data-testid="generated-loading">
      <div className="grid gap-2">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-7 w-80" />
        <Skeleton className="h-5 w-24" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,420px)] items-start gap-6">
        <div className="grid gap-6">
          <div className="grid gap-3 rounded-md bg-surface p-5 shadow-card">
            <Skeleton className="h-5 w-40" />
            {['a', 'b', 'c', 'd', 'e'].map((k) => (
              <Skeleton key={k} className="h-6 w-full" />
            ))}
          </div>
          <div className="grid gap-3 rounded-md bg-surface p-5 shadow-card">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
        <div className="grid min-h-[480px] content-between gap-3 rounded-md bg-surface p-5 shadow-card">
          <div className="grid gap-2">
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-full" />
          </div>
          <Skeleton className="h-9 w-full" />
        </div>
      </div>
    </div>
  );
}
