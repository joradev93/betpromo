'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { extensionBridge, ping } from '@/lib/extension-bridge.ts';
import { type OnboardingDraft, loadDraft } from '@/onboarding/draft.ts';
import { type NavigatorLike, browserSupport } from '../../(app)/extension/detect.ts';
import { createProjectAction, domainStatusAction } from './actions.ts';
import { BACK, CONTINUE, DO_LATER, SKIP_FOR_NOW, STEP_COUNT, stepLabel } from './copy.ts';
import { StepCompetitors } from './step-competitors.tsx';
import { StepExtension } from './step-extension.tsx';
import { StepProfile } from './step-profile.tsx';
import { StepReview } from './step-review.tsx';
import { StepSetup } from './step-setup.tsx';
import {
  type DomainStatus,
  type ExtensionView,
  type Step,
  type Update,
  createFromDraft,
  emptyDraft,
  persistDraft,
  profileComplete,
  promotionsUrlError,
  startStep,
} from './steps.ts';

/** How often the extension is looked for on steps 4 and 5 (spec §5.2: every 1 s). */
const PING_MS = 1000;
/** The pause after the last competitor change before their status is looked up. */
const STATUS_DEBOUNCE_MS = 300;

const noSubscription = (): (() => void) => () => undefined;

/**
 * The onboarding wizard (S10d spec §5.2). The draft lives in localStorage only, so nothing is
 * rendered from it on the server: the first paint is a skeleton, and the form appears once the
 * browser has read the draft.
 */
export function Wizard({
  limit,
  requestedStep,
}: {
  readonly limit: number;
  readonly requestedStep: Step | undefined;
}) {
  const inBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  if (!inBrowser) return <WizardSkeleton />;
  return <WizardForm limit={limit} requestedStep={requestedStep} />;
}

function WizardSkeleton() {
  return (
    <div data-testid="onboarding-loading" className="grid gap-6">
      <Skeleton className="h-4 w-20" />
      <div className="grid gap-2">
        <Skeleton className="h-7 w-72" />
        <Skeleton className="h-4 w-full max-w-lg" />
      </div>
      <Skeleton className="h-8 w-full max-w-md" />
      <Skeleton className="h-8 w-full max-w-md" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

function WizardForm({
  limit,
  requestedStep,
}: {
  readonly limit: number;
  readonly requestedStep: Step | undefined;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<OnboardingDraft>(
    () => loadDraft(window.localStorage, new Date()) ?? emptyDraft(new Date()),
  );
  // Nothing is written until the operator changes something: an untouched form leaves no draft.
  const [touched, setTouched] = useState(false);
  const [showErrors, setShowErrors] = useState<Step | undefined>(undefined);
  const [statuses, setStatuses] = useState<Readonly<Record<string, DomainStatus>>>({});
  const [support] = useState(() => browserSupport(navigator as NavigatorLike));
  const [found, setFound] = useState<boolean | undefined>(undefined);
  const [createError, setCreateError] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  // Uploads still in flight: Continue and Create wait for them, so no file is left out.
  const [uploads, setUploads] = useState(0);
  // Create is running (set before the request, cleared only on a refusal). The draft was cleared
  // first and a success redirects, so nothing may change or save the draft meanwhile.
  const creating = useRef(false);

  const step = startStep(requestedStep, draft);
  const extension: ExtensionView =
    found === true
      ? 'connected'
      : found === undefined
        ? 'checking'
        : support === 'chrome'
          ? 'missing'
          : 'not_chrome';

  const update: Update = useCallback((change) => {
    if (creating.current) return;
    setTouched(true);
    setDraft((d) => change(d));
  }, []);

  const trackUpload = useCallback((change: 1 | -1) => {
    setUploads((n) => n + change);
  }, []);

  // Every change is saved, with the step the operator is on; nothing while create runs.
  useEffect(() => {
    persistDraft(
      window.localStorage,
      draft,
      step,
      { touched, creating: creating.current },
      new Date(),
    );
  }, [draft, step, touched]);

  // The address always names the step shown: a resumed step is written into it, and a step
  // ahead of an incomplete step 1 goes back to step 1.
  useEffect(() => {
    if (step !== requestedStep) router.replace(`/onboarding?step=${String(step)}`);
  }, [step, requestedStep, router]);

  // "ready to scan" / "new site": looked up 300 ms after the last change. A failed lookup shows
  // no status at all, never "new site".
  const domainsKey = draft.competitors.map((c) => c.domain).join(' ');
  useEffect(() => {
    if (step !== 3 || domainsKey === '') return;
    const domains = domainsKey.split(' ');
    let cancelled = false;
    const timer = setTimeout(() => {
      domainStatusAction(domains).then(
        (known) => {
          if (cancelled) return;
          setStatuses(
            Object.fromEntries(domains.map((d) => [d, known.includes(d) ? 'ready' : 'new'])),
          );
        },
        () => {
          if (!cancelled) setStatuses(Object.fromEntries(domains.map((d) => [d, 'unknown'])));
        },
      );
    }, STATUS_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [step, domainsKey]);

  // Live detection on steps 4 and 5: flips to connected without a reload.
  useEffect(() => {
    if (step < 4) return;
    const bridge = extensionBridge();
    let stopped = false;
    const check = (): void => {
      void ping(bridge).then((ok) => {
        if (!stopped) setFound(ok);
      });
    };
    check();
    const timer = setInterval(check, PING_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [step]);

  const go = (to: number): void => {
    setShowErrors(undefined);
    setTouched(true);
    router.push(`/onboarding?step=${String(to)}`);
  };

  const next = (): void => {
    if (step === 1 && !profileComplete(draft)) {
      setShowErrors(1);
      return;
    }
    if (step === 2 && promotionsUrlError(draft)) {
      setShowErrors(2);
      return;
    }
    go(step + 1);
  };

  const create = (): void => {
    if (creating.current || uploads > 0) return;
    creating.current = true;
    setCreateError(undefined);
    startTransition(async () => {
      const message = await createFromDraft(
        window.localStorage,
        { ...draft, step },
        createProjectAction,
        new Date(),
      );
      if (message !== undefined) {
        creating.current = false;
        setCreateError(message);
      }
    });
  };

  return (
    <div className="grid gap-8">
      <p className="font-mono text-xs text-tertiary">{stepLabel(step)}</p>
      {step === 1 ? (
        <StepProfile draft={draft} update={update} showErrors={showErrors === 1} />
      ) : null}
      {step === 2 ? (
        <StepSetup
          draft={draft}
          update={update}
          showErrors={showErrors === 2}
          onUpload={trackUpload}
        />
      ) : null}
      {step === 3 ? (
        <StepCompetitors draft={draft} update={update} limit={limit} statuses={statuses} />
      ) : null}
      {step === 4 ? <StepExtension extension={extension} /> : null}
      {step === 5 ? (
        <StepReview
          draft={draft}
          limit={limit}
          extension={extension}
          pending={pending}
          uploading={uploads > 0}
          error={createError}
          onCreate={create}
        />
      ) : null}
      <footer className="flex items-center gap-3 border-t border-subtle pt-6">
        {step > 1 ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => go(step - 1)}>
            {BACK}
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          {step === 3 ? (
            <Button type="button" variant="secondary" onClick={() => go(4)}>
              {SKIP_FOR_NOW}
            </Button>
          ) : null}
          {step === 4 && extension !== 'connected' ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                update((d) => ({ ...d, extensionLater: true }));
                go(5);
              }}
            >
              {DO_LATER}
            </Button>
          ) : null}
          {step < STEP_COUNT ? (
            <Button type="button" disabled={uploads > 0} onClick={next}>
              {CONTINUE}
            </Button>
          ) : null}
        </div>
      </footer>
    </div>
  );
}
