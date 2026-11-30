import { Skeleton } from '@/components/ui/skeleton.tsx';

/** Page load shows skeletons in the shape of the rows, never a spinner (design brief §7). */
export default function SourcesLoading() {
  return (
    <div className="grid gap-6" data-testid="sources-loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid gap-3 rounded-md border border-subtle bg-surface p-4">
        {['a', 'b', 'c', 'd'].map((k) => (
          <Skeleton key={k} className="h-5 w-full" />
        ))}
      </div>
    </div>
  );
}
