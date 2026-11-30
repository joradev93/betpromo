import { Skeleton } from '@/components/ui/skeleton.tsx';

/** Page load shows skeletons in the shape of the flag list, never a spinner (design brief §7). */
export default function ComplianceLoading() {
  return (
    <div className="grid gap-6" data-testid="compliance-loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-96" />
      </div>
      {['a', 'b', 'c'].map((k) => (
        <div key={k} className="grid gap-3 rounded-md border border-subtle bg-surface p-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}
