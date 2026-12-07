import { Badge } from '@/components/ui/badge.tsx';

/**
 * A page whose feature is not available yet (design brief §7a "Unavailable features are visible,
 * not hidden"): the page header, then one card that says what the feature will do, with a "Coming
 * soon" badge. Direction without a date; nothing on it is a control.
 */
export function ComingSoonPage({
  title,
  sub,
  summary,
  points,
}: {
  readonly title: string;
  readonly sub: string;
  /** One or two sentences: what the feature is for. */
  readonly summary: string;
  /** What it will do, one line each. */
  readonly points: readonly string[];
}) {
  return (
    <div className="grid gap-6" data-testid="coming-soon">
      <header className="grid gap-1">
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        <p className="text-small text-tertiary">{sub}</p>
      </header>
      <section
        aria-labelledby="coming-soon-title"
        className="grid max-w-3xl gap-4 rounded-md bg-surface p-6 shadow-card"
      >
        <div className="flex items-center gap-3">
          <h2 id="coming-soon-title" className="text-base font-bold">
            What this page will do
          </h2>
          <Badge variant="accent">Coming soon</Badge>
        </div>
        <p className="text-sm text-secondary">{summary}</p>
        <ul className="grid list-disc gap-1.5 pl-5 text-sm text-secondary">
          {points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
