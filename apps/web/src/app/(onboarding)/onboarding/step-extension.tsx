import { useState } from 'react';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import {
  ADDRESS_COPIED,
  CHROME_WEB_STORE,
  COPY_ADDRESS,
  DOWNLOAD_EXTENSION,
  EXTENSION_CONNECTED,
  EXTENSION_SUB,
  EXTENSION_TITLE,
  EXTENSION_WAITING,
  EXTENSIONS_PAGE,
  GUIDE_STEPS,
  LATER_LINE,
  NOT_CHROME,
} from './copy.ts';
import { StepHeader } from './fields.tsx';
import type { ExtensionView } from './steps.ts';

const PANEL = 'grid gap-1 rounded-md bg-surface shadow-card p-4';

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
                  {i === 1 ? (
                    <>
                      {' '}
                      <CopyAddress />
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

/**
 * Chrome refuses to open chrome:// pages from a web page (a link or window.open does nothing), so
 * step 2 of the guide copies the address for the operator to paste into a new tab.
 */
function CopyAddress() {
  const [copied, setCopied] = useState(false);
  const copy = (): void => {
    void navigator.clipboard.writeText(EXTENSIONS_PAGE).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={copy}>
        {COPY_ADDRESS}
      </Button>
      {copied ? (
        <span role="status" className="ml-2 text-xs text-tertiary">
          {ADDRESS_COPIED}
        </span>
      ) : null}
    </>
  );
}
