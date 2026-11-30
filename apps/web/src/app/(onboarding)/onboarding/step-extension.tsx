import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import {
  CHROME_WEB_STORE,
  DOWNLOAD_EXTENSION,
  EXTENSION_CONNECTED,
  EXTENSION_SUB,
  EXTENSION_TITLE,
  EXTENSION_WAITING,
  GUIDE_STEPS,
  LATER_LINE,
  NOT_CHROME,
} from './copy.ts';
import { StepHeader } from './fields.tsx';
import type { ExtensionView } from './steps.ts';

const PANEL = 'grid gap-1 rounded-md border border-subtle bg-surface p-4';

/**
 * Step 4: download, the S07 install guide and live detection (spec §5.2). The wizard pings the
 * extension every second and passes the result in, so the step flips to connected without reload.
 */
export function StepExtension({ extension }: { readonly extension: ExtensionView }) {
  return (
    <div className="grid gap-6">
      <StepHeader title={EXTENSION_TITLE} sub={EXTENSION_SUB} />
      <section data-testid="onboarding-extension" data-state={extension} className="grid gap-4">
        {extension === 'checking' ? (
          <>
            <Skeleton className="h-5 w-64" />
            <Skeleton className="h-24 w-full" />
          </>
        ) : null}
        {extension === 'connected' ? (
          <div className={PANEL}>
            <p className="inline-flex items-center gap-2 text-sm font-medium text-primary">
              <StatusDot status="success" />
              {EXTENSION_CONNECTED}
            </p>
          </div>
        ) : null}
        {extension === 'not_chrome' ? (
          <div className={PANEL}>
            <p className="text-sm text-primary">{NOT_CHROME}</p>
          </div>
        ) : null}
        {extension === 'missing' ? (
          <>
            <div className={PANEL}>
              <p className="inline-flex items-center gap-2 text-sm text-secondary">
                <StatusDot status="neutral" />
                {EXTENSION_WAITING}
              </p>
            </div>
            <ol className="grid list-decimal gap-2 pl-5 text-sm text-secondary">
              {GUIDE_STEPS.map((step, i) => (
                <li key={step}>
                  {step}
                  {i === 0 ? (
                    <>
                      {' '}
                      <Button asChild variant="secondary" size="sm">
                        <a href="/api/extension/download" download>
                          {DOWNLOAD_EXTENSION}
                        </a>
                      </Button>
                    </>
                  ) : null}
                </li>
              ))}
            </ol>
            <SoonBadge>
              <span className="text-small text-secondary">{CHROME_WEB_STORE}</span>
            </SoonBadge>
          </>
        ) : null}
      </section>
      {extension === 'connected' ? null : <p className="text-xs text-tertiary">{LATER_LINE}</p>}
    </div>
  );
}
