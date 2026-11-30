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
import { type CreatePhase, CreateProgress } from './create-progress.tsx';
import {
  BACK,
  COMPETITOR_REQUIRED,
  CONTINUE,
  CONTINUE_TO_REVIEW,
  DO_LATER,
  STEP_COUNT,
} from './copy.ts';
import { StepCompetitors } from './step-competitors.tsx';
import { StepExtension } from './step-extension.tsx';
import { StepProfile } from './step-profile.tsx';
import { StepReview } from './step-review.tsx';
import { StepSetup } from './step-setup.tsx';
import { Stepper } from './stepper.tsx';
import {
  type DomainStatus,
  type ExtensionView,
  type Step,
  type Update,
  allowedStep,
  canOpenStep,
  competitorsComplete,
  createFromDraft,
  createLines,
  emptyDraft,
  nextStep,
  persistDraft,
  profileComplete,
  promotionsUrlError,
  returnsToReview,
  startStep,
  stepPath,
  stepState,
} from './steps.ts';

/** How often the extension is looked for on steps 4 and 5 (spec §5.2: every 1 s). */
const PING_MS = 1000;
/** The pause after the last competitor change before their status is looked up. */
const STATUS_DEBOUNCE_MS = 300;
/** How long each line of the create screen shows before the next one ticks. */
const CREATE_LINE_MS = 550;
/** How long the created screen shows before the wizard goes on to /scan by itself. */
const CREATED_MS = 3500;

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const noSubscription = (): (() => void) => () => undefined;

/**
 * The onboarding wizard (S10d spec §5.2). The draft lives in localStorage only, so nothing is
 * rendered from it on the server: the first paint is a skeleton, and the form appears once the
 * browser has read the draft.
 */
export function Wizard({
  limit,
  requestedStep,
  fromReview,
}: {
  readonly limit: number;
  readonly requestedStep: Step | undefined;
  /** The step was opened with Edit on Review: Continue goes back to Review. */
  readonly fromReview: boolean;
}) {
  const inBrowser = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  if (!inBrowser) return <WizardSkeleton />;
  return <WizardForm limit={limit} requestedStep={requestedStep} fromReview={fromReview} />;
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
  fromReview,
}: {
  readonly limit: number;
  readonly requestedStep: Step | undefined;
  readonly fromReview: boolean;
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
  // The create screen: shown from the click until the wizard leaves for /scan.
  const [createPhase, setCreatePhase] = useState<CreatePhase | undefined>(undefined);
  const [createLineList, setCreateLineList] = useState<readonly string[]>([]);
  // Uploads still in flight: Continue and Create wait for them, so no file is left out.
  const [uploads, setUploads] = useState(0);
  // Create is running (set before the request, cleared only on a refusal). The draft was cleared
  // first and a success redirects, so nothing may change or save the draft meanwhile.
  const creating = useRef(false);

  const step = startStep(requestedStep, draft);
  // Once Review has been seen, Continue on an earlier step goes straight back to it.
  const toReview = returnsToReview(draft, fromReview);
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
    if (step !== requestedStep) router.replace(stepPath(step, toReview));
  }, [step, requestedStep, toReview, router]);

  // The furthest step opened is kept in the draft: the stepper can open any step up to it.
  useEffect(() => {
    if (creating.current) return;
    setDraft((d) => ((d.reached ?? 1) >= step ? d : { ...d, reached: step }));
  }, [step]);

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

  const go = (to: Step): void => {
    setShowErrors(undefined);
    setTouched(true);
    router.push(stepPath(to, toReview));
  };

  // The checks Continue makes before leaving the step on screen; false shows why it stays.
  const canLeave = (): boolean => {
    if (step === 1 && !profileComplete(draft)) {
      setShowErrors(1);
      return false;
    }
    if (step === 2 && promotionsUrlError(draft)) {
      setShowErrors(2);
      return false;
    }
    return !(step === 3 && !competitorsComplete(draft));
  };

  const next = (): void => {
    if (canLeave()) go(nextStep(step, toReview));
  };

  // A stepper jump forward is checked like Continue; one that would pass a blocking step (an
  // earlier answer that is no longer valid) stops at that step and shows why.
  const open = (target: Step): void => {
    if (target > step && !canLeave()) return;
    const to = allowedStep(target, draft);
    go(to);
    if (to !== target) setShowErrors(to);
  };

  // After a create, the created screen shows for a moment, then the wizard goes to /scan.
  useEffect(() => {
    if (createPhase !== 'done') return;
    const timer = setTimeout(() => router.replace('/scan'), CREATED_MS);
    return () => clearTimeout(timer);
  }, [createPhase, router]);

  const create = (): void => {
    if (creating.current || uploads > 0) return;
    creating.current = true;
    setCreateError(undefined);
    const lines = createLines(draft);
    setCreateLineList(lines);
    setCreatePhase('working');
    startTransition(async () => {
      // Every line but the last gets its moment on screen, however fast the server answers.
      const [message] = await Promise.all([
        createFromDraft(window.localStorage, { ...draft, step }, createProjectAction, new Date()),
        wait(CREATE_LINE_MS * (lines.length - 1)),
      ]);
      if (message !== undefined) {
        creating.current = false;
        setCreatePhase(undefined);
        setCreateError(message);
        return;
      }
      setCreatePhase('done');
    });
  };

  return (
    <div className="grid gap-8">
      {createPhase === undefined ? null : (
        <CreateProgress
          phase={createPhase}
          lines={createLineList}
          stepMs={CREATE_LINE_MS}
          onContinue={() => router.replace('/scan')}
        />
      )}
      <Stepper
        step={step}
        states={([1, 2, 3, 4, 5] as const).map((t) => stepState(t, step, draft, extension))}
        canOpen={(target) => !pending && canOpenStep(target, step, draft)}
        onOpen={open}
      />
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
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => go((step - 1) as Step)}
          >
            {BACK}
          </Button>
        ) : null}
        <div className="ml-auto flex items-center gap-3">
          {step === 3 && !competitorsComplete(draft) ? (
            <p className="text-xs text-tertiary">{COMPETITOR_REQUIRED}</p>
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
            <Button
              type="button"
              disabled={uploads > 0 || (step === 3 && !competitorsComplete(draft))}
              onClick={next}
            >
              {toReview ? CONTINUE_TO_REVIEW : CONTINUE}
            </Button>
          ) : null}
        </div>
      </footer>
    </div>
  );
}
