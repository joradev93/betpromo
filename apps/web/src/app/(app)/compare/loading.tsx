import { Skeleton } from '@/components/ui/skeleton.tsx';

/** Page load shows skeletons in the shape of the coverage grid, never a spinner (design brief §7). */
export default function CompareLoading() {
  return (
    <div className="grid gap-6" data-testid="compare-loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="grid gap-3 rounded-md border border-subtle bg-surface p-5">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-full" />
        {['a', 'b', 'c', 'd'].map((k) => (
          <Skeleton key={k} className="h-11 w-full" />
        ))}
      </div>
    </div>
  );
}
