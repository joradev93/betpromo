import { Skeleton } from '@/components/ui/skeleton.tsx';

/** Page load shows skeletons in the shape of the blocks, never a spinner (design brief §7). */
export default function ScanLoading() {
  return (
    <div className="grid gap-6" data-testid="capture-loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-96" />
      </div>
      {['a', 'b', 'c'].map((k) => (
        <div key={k} className="grid gap-3 rounded-md border border-subtle bg-surface p-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-80" />
          <Skeleton className="h-4 w-64" />
        </div>
      ))}
    </div>
  );
}
