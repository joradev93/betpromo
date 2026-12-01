import { Skeleton } from '@/components/ui/skeleton.tsx';

/** Page load shows skeletons in the shape of the settings row and the table, never a spinner. */
export default function GenerateLoading() {
  return (
    <div className="grid gap-6" data-testid="generate-loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="flex items-end gap-8 rounded-md bg-surface p-5 shadow-card">
        <Skeleton className="h-9 w-20" />
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-9 w-56" />
        <Skeleton className="ml-auto h-9 w-48" />
      </div>
      <div className="grid gap-3 rounded-md bg-surface p-5 shadow-card">
        <Skeleton className="h-5 w-full" />
        {['a', 'b', 'c', 'd'].map((k) => (
          <Skeleton key={k} className="h-8 w-full" />
        ))}
      </div>
    </div>
  );
}
