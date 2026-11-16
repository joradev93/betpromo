'use client';

import { useEffect, useState } from 'react';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { EXTENSION_ID } from '@/lib/extension-id.ts';
import type { Detection, NavigatorLike, SendMessage } from './detect.ts';
import { browserSupport, detectExtension } from './detect.ts';
import { LearnSite } from './learn-site.tsx';

type View = { readonly state: 'checking' } | Detection | { readonly state: 'not_chrome' };

/** How often a missing extension is looked for again (spec stage 07: it resumes on its own). */
const RECHECK_MS = 3000;

function sender(): SendMessage | undefined {
  const runtime = (window as unknown as { chrome?: { runtime?: { sendMessage?: SendMessage } } })
    .chrome?.runtime;
  const send = runtime?.sendMessage;
  return send === undefined
    ? undefined
    : (id, message, reply) => send.call(runtime, id, message, reply);
}

export function ExtensionStatus() {
  const [view, setView] = useState<View>({ state: 'checking' });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async (): Promise<void> => {
      const found = await detectExtension(sender(), EXTENSION_ID);
      if (stopped) return;
      if (found.state === 'installed') {
        setView(found);
        return;
      }
      setView(
        browserSupport(navigator as NavigatorLike) === 'chrome' ? found : { state: 'not_chrome' },
      );
      timer = setTimeout(() => void check(), RECHECK_MS);
    };
    void check();
    return () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);

  if (view.state === 'checking') {
    return (
      <section data-testid="extension-state" data-state="checking" className="grid gap-3">
        <Skeleton className="h-5 w-64" />
        <Skeleton className="h-24 w-full" />
      </section>
    );
  }

  if (view.state === 'installed') {
    return (
      <div className="grid gap-6">
        <section
          data-testid="extension-state"
          data-state="installed"
          className="grid gap-1 rounded-md border border-subtle bg-surface p-4"
        >
          <p className="text-sm font-medium text-primary">
            Extension installed, version {view.version}
          </p>
          <p className="text-small text-tertiary">You can learn a competitor site below.</p>
        </section>
        <LearnSite />
      </div>
    );
  }

  if (view.state === 'not_chrome') {
    return (
      <section
        data-testid="extension-state"
        data-state="not_chrome"
        className="grid gap-1 rounded-md border border-subtle bg-surface p-4"
      >
        <p className="text-sm font-medium text-primary">
          BetPromoAI&apos;s extension runs in Google Chrome only
        </p>
        <p className="text-small text-tertiary">
          Open this page in Google Chrome to install it. Other browsers, including Edge and Brave,
          are not supported.
        </p>
      </section>
    );
  }

  return (
    <section data-testid="extension-state" data-state="missing" className="grid gap-6">
      <div className="grid gap-1 rounded-md border border-subtle bg-surface p-4">
        <p className="text-sm font-medium text-primary">The extension is not installed yet</p>
        <p className="text-small text-tertiary">
          This page notices the install by itself. Keep it open while you follow the steps.
        </p>
      </div>
      <ol className="grid list-decimal gap-2 pl-5 text-sm text-secondary">
        <li>
          Download the extension and unzip it into a folder you will keep.{' '}
          <Button asChild variant="secondary" size="sm">
            <a href="/api/extension/download" download>
              Download extension
            </a>
          </Button>
        </li>
        <li>
          Open <code className="text-primary">chrome://extensions</code> in a new tab.
        </li>
        <li>Switch on Developer mode, top right.</li>
        <li>Click Load unpacked and choose the unzipped folder.</li>
      </ol>
      <div className="grid gap-2">
        <h2 className="text-sm font-medium text-primary">Other ways to install</h2>
        <p className="text-small text-tertiary">
          Your IT team can install the extension for every user through Chrome policy, if your
          computers are centrally managed. Ask us for the extension id and update address.
        </p>
        <SoonBadge>
          <span className="text-small text-secondary">Chrome Web Store</span>
        </SoonBadge>
      </div>
    </section>
  );
}
