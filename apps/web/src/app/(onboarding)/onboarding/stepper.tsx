import { Check, Minus } from 'lucide-react';
import { cn } from '@/lib/cn.ts';
import { STEP_NAMES, STEP_STATE_LABEL, stepLabel } from './copy.ts';
import type { Step, StepState } from './steps.ts';

/**
 * The onboarding stepper, above every step. Each step shows its own state, from the answers
 * (stepState): done, skipped, current or not reached. A step up to the furthest one reached can be
 * opened again; a skipped step never shows a tick (design brief §7a).
 */
export function Stepper({
  step,
  states,
  canOpen,
  onOpen,
}: {
  readonly step: Step;
  /** The state of steps 1 to 5, in order. */
  readonly states: readonly StepState[];
  readonly canOpen: (target: Step) => boolean;
  readonly onOpen: (target: Step) => void;
}) {
  return (
    <nav aria-label="Onboarding steps" className="grid gap-3">
      <p className="font-mono text-xs text-tertiary">{stepLabel(step)}</p>
      <ol className="flex items-center gap-2">
        {STEP_NAMES.map((name, i) => {
          const target = (i + 1) as Step;
          const state = states[i] ?? 'todo';
          const openable = canOpen(target);
          const box = (
            <span
              aria-hidden="true"
              className={cn(
                'flex size-5 shrink-0 items-center justify-center rounded-sm border font-mono text-xs',
                state === 'current' && 'border-accent-strong bg-accent-strong text-on-accent',
                state === 'done' && 'border-accent text-accent-text',
                state === 'skipped' && 'border-default text-tertiary',
                state === 'todo' && 'border-default text-tertiary',
              )}
            >
              {state === 'done' ? (
                <Check className="size-3" />
              ) : state === 'skipped' ? (
                <Minus className="size-3" />
              ) : (
                String(target)
              )}
            </span>
          );
          const label = (
            <span
              className={cn(
                'text-small',
                state === 'current'
                  ? 'font-medium text-primary'
                  : state === 'done'
                    ? 'text-secondary'
                    : 'text-tertiary',
              )}
            >
              {name}
              <span className="sr-only">{`, ${STEP_STATE_LABEL[state]}`}</span>
            </span>
          );
          return (
            <li key={name} data-state={state} className="flex items-center gap-2">
              {i > 0 ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-6 border-t',
                    state === 'todo' ? 'border-default' : 'border-accent',
                  )}
                />
              ) : null}
              {openable ? (
                <button
                  type="button"
                  onClick={() => onOpen(target)}
                  className="flex items-center gap-2 rounded-sm transition-colors duration-150 ease-out hover:text-primary"
                >
                  {box}
                  {label}
                </button>
              ) : (
                <span
                  className="flex items-center gap-2"
                  aria-current={state === 'current' ? 'step' : undefined}
                >
                  {box}
                  {label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
