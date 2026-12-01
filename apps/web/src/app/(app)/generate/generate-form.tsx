'use client';

import { verticalLabel } from '@betpromo/alert/format';
import type { Vertical } from '@betpromo/domain';
import type { Stance } from '@betpromo/generation';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { cn } from '@/lib/cn.ts';
import { SELECT_CLASS } from '../../(onboarding)/onboarding/fields.tsx';
import { generateAction } from './actions.ts';
import {
  COUNT_LABEL,
  GENERATE_BUTTON,
  PRODUCTS_LABEL,
  PRODUCTS_REQUIRED,
  STANCE_HINT,
  STANCE_LABEL,
  STANCE_TEXT,
} from './copy.ts';

/** The counts offered (the generator allows up to 20). */
export const COUNTS = [3, 5, 10] as const;
const STANCES: readonly Stance[] = ['conservative', 'aggressive'];

const label = 'text-xs font-medium uppercase tracking-wider text-tertiary';

export interface FormDefaults {
  readonly count: number;
  readonly verticals: readonly Vertical[];
  readonly stance: Stance;
}

/**
 * The settings row above the one button (decision 31: "a settings row covers the rest without
 * becoming a form"): how many, which products (only the operator's active ones), and the stance.
 * A new batch opens in the table below.
 */
export function GenerateForm({
  products,
  defaults,
}: {
  /** The operator's active verticals. */
  readonly products: readonly Vertical[];
  readonly defaults: FormDefaults;
}) {
  const router = useRouter();
  const [count, setCount] = useState<number>(defaults.count);
  const [verticals, setVerticals] = useState<readonly Vertical[]>(
    defaults.verticals.filter((v) => products.includes(v)),
  );
  const [stance, setStance] = useState<Stance>(defaults.stance);
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  const toggle = (v: Vertical) =>
    setVerticals((current) =>
      current.includes(v)
        ? current.filter((x) => x !== v)
        : products.filter((p) => p === v || current.includes(p)),
    );

  const submit = () => {
    if (verticals.length === 0) {
      setError(PRODUCTS_REQUIRED);
      return;
    }
    setError(undefined);
    startTransition(async () => {
      const result = await generateAction({ count, verticals: [...verticals], stance });
      if (result.ok) router.push(`/generate?batch=${result.batchId}`);
      else setError(result.message);
    });
  };

  return (
    <form
      data-testid="generate-settings"
      className="grid gap-3 rounded-md bg-surface p-5 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <label className="grid gap-1.5">
          <span className={label}>{COUNT_LABEL}</span>
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
            className={SELECT_CLASS}
          >
            {COUNTS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="grid gap-1.5">
          <legend className={cn(label, 'mb-1.5')}>{PRODUCTS_LABEL}</legend>
          <div className="flex h-9 items-center gap-5">
            {products.map((v) => (
              <label key={v} className="inline-flex items-center gap-2 text-sm text-primary">
                <input
                  type="checkbox"
                  checked={verticals.includes(v)}
                  onChange={() => toggle(v)}
                  className="size-3.5 accent-accent"
                />
                {verticalLabel(v)}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="grid gap-1.5">
          <legend className={cn(label, 'mb-1.5')}>{STANCE_LABEL}</legend>
          <div className="flex h-9 overflow-hidden rounded-sm border border-default">
            {STANCES.map((s) => (
              <label
                key={s}
                className={cn(
                  'inline-flex cursor-pointer items-center px-3 text-sm transition-colors duration-150 ease-out',
                  stance === s ? 'bg-accent-muted text-accent-text' : 'bg-surface text-secondary',
                )}
              >
                <input
                  type="radio"
                  name="stance"
                  value={s}
                  checked={stance === s}
                  onChange={() => setStance(s)}
                  className="sr-only"
                />
                {STANCE_TEXT[s]}
              </label>
            ))}
          </div>
        </fieldset>
        <Button
          type="submit"
          className="ml-auto"
          submitting={pending}
          disabled={products.length === 0}
          data-testid="generate"
        >
          {GENERATE_BUTTON}
        </Button>
      </div>
      <p className="text-xs text-tertiary">{STANCE_HINT[stance]}</p>
      {error === undefined ? null : (
        <p role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
