import { Skeleton } from '@/components/ui/skeleton.tsx';

/** Page load shows skeletons in the shape of the four sections, never a spinner (design brief §7). */
export default function SettingsLoading() {
  return (
    <div className="grid gap-6" data-testid="settings-loading">
      <div className="grid gap-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-80" />
      </div>
      {['products', 'competitors', 'rules', 'limits'].map((k) => (
        <div key={k} className="grid gap-3 rounded-md bg-surface p-5 shadow-card">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-96" />
          <Skeleton className="h-8 w-full" />
        </div>
      ))}
    </div>
  );
}
