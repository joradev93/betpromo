'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { InfoTip } from '@/components/ui/info-tip.tsx';
import { cn } from '@/lib/cn.ts';
import { Field, TextInput } from '../../(onboarding)/onboarding/fields.tsx';
import { saveGenerationLimitsAction } from './limits-actions.ts';
import {
  BLANK_HINT,
  CURRENCY_INFO,
  CURRENCY_LABEL,
  CURRENCY_PLACEHOLDER,
  LIMITS_SAVED,
  MAX_BONUS_INFO,
  MAX_BONUS_LABEL,
  MAX_MATCH_INFO,
  MAX_MATCH_LABEL,
  MAX_SPINS_INFO,
  MAX_SPINS_LABEL,
  MAX_WAGERING_INFO,
  MAX_WAGERING_LABEL,
  MIN_WAGERING_INFO,
  MIN_WAGERING_LABEL,
  PERCENT_UNIT,
  SAVE_LIMITS,
  SAVING_LIMITS,
  SPINS_UNIT,
  WAGERING_UNIT,
  conflictText,
} from './limits-copy.ts';
import type { LimitsErrors, LimitsForm } from './limits-form.ts';
import { LIMITS_FORM_KEYS, keepCurrency, nextNumber, wageringConflicts } from './limits-form.ts';

type NumberKey = Exclude<keyof LimitsForm, 'currency'>;

/** One numbers-only box: digits and one decimal point, typed or pasted; the unit sits outside. */
function NumberBox({
  name,
  label,
  info,
  unit,
  whole = false,
  form,
  errors,
  disabled,
  onChange,
}: {
  readonly name: NumberKey;
  readonly label: string;
  /** The short explanation in the label's info tooltip. */
  readonly info: string;
  readonly unit?: string;
  readonly whole?: boolean;
  readonly form: LimitsForm;
  readonly errors: LimitsErrors;
  readonly disabled: boolean;
  readonly onChange: (name: NumberKey, value: string) => void;
}) {
  const id = `limit-${name}`;
  return (
    <Field id={id} label={label} error={errors[name]} info={<InfoTip label={label} text={info} />}>
      <div className="flex items-center gap-2">
        <TextInput
          id={id}
          data-testid={id}
          inputMode={whole ? 'numeric' : 'decimal'}
          autoComplete="off"
          value={form[name]}
          invalid={errors[name] !== undefined}
          disabled={disabled}
          className="w-28"
          onChange={(e) => onChange(name, nextNumber(e.target.value, form[name], whole))}
        />
        {unit === undefined ? null : <span className="text-sm text-secondary">{unit}</span>}
      </div>
    </Field>
  );
}

const same = (a: LimitsForm, b: LimitsForm): boolean =>
  LIMITS_FORM_KEYS.every((k) => a[k] === b[k]);

/**
 * The operator's generation limits (backlog design 2026-12-01, item 2): business limits for drafts
 * only, all optional. A warning names each own wagering rule a lowest wagering cannot reach: the
 * rule wins when drafts are generated. Save is enabled for a change.
 */
export function GenerationLimitsForm({
  saved: initial,
  wageringRules,
}: {
  readonly saved: LimitsForm;
  /** The operator's active maximum-wagering rules. */
  readonly wageringRules: readonly { readonly id: string; readonly max: number }[];
}) {
  const [saved, setSaved] = useState<LimitsForm>(initial);
  const [form, setForm] = useState<LimitsForm>(initial);
  const [errors, setErrors] = useState<LimitsErrors>({});
  const [message, setMessage] = useState<{ text: string; error: boolean } | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const conflicts = wageringConflicts(form.min_wagering, wageringRules);

  const change = (name: keyof LimitsForm, value: string): void => {
    setForm((f) => ({ ...f, [name]: value }));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([key]) => key !== name)));
    setMessage(undefined);
  };

  const save = (): void => {
    startTransition(async () => {
      const result = await saveGenerationLimitsAction(form);
      if (result.ok) {
        setSaved(result.saved);
        setForm(result.saved);
        setErrors({});
        setMessage({ text: LIMITS_SAVED, error: false });
      } else {
        setErrors(result.errors ?? {});
        setMessage({ text: result.message, error: true });
      }
    });
  };

  const box = { form, errors, disabled: pending, onChange: change };
  return (
    <form
      data-testid="generation-limits"
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="text-xs text-tertiary">{BLANK_HINT}</p>
      <div className="grid grid-cols-3 gap-x-6 gap-y-4">
        <NumberBox
          name="min_wagering"
          label={MIN_WAGERING_LABEL}
          info={MIN_WAGERING_INFO}
          unit={WAGERING_UNIT}
          {...box}
        />
        <NumberBox
          name="max_wagering"
          label={MAX_WAGERING_LABEL}
          info={MAX_WAGERING_INFO}
          unit={WAGERING_UNIT}
          {...box}
        />
        <NumberBox
          name="max_match_percent"
          label={MAX_MATCH_LABEL}
          info={MAX_MATCH_INFO}
          unit={PERCENT_UNIT}
          {...box}
        />
        <NumberBox name="max_bonus" label={MAX_BONUS_LABEL} info={MAX_BONUS_INFO} {...box} />
        <Field
          id="limit-currency"
          label={CURRENCY_LABEL}
          error={errors.currency}
          info={<InfoTip label={CURRENCY_LABEL} text={CURRENCY_INFO} />}
        >
          <TextInput
            id="limit-currency"
            data-testid="limit-currency"
            autoComplete="off"
            placeholder={CURRENCY_PLACEHOLDER}
            value={form.currency}
            invalid={errors.currency !== undefined}
            disabled={pending}
            className="w-20"
            onChange={(e) => change('currency', keepCurrency(e.target.value))}
          />
        </Field>
        <NumberBox
          name="max_free_spins"
          label={MAX_SPINS_LABEL}
          info={MAX_SPINS_INFO}
          unit={SPINS_UNIT}
          whole
          {...box}
        />
      </div>
      {conflicts.length === 0 ? null : (
        <ul
          data-testid="limit-conflict"
          className="grid gap-1 rounded-sm border-l-4 border-l-warning bg-canvas p-3 text-small text-secondary"
        >
          {conflicts.map((c) => (
            <li key={c.id}>{conflictText(c.id, c.max, Number(form.min_wagering))}</li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          size="sm"
          disabled={same(form, saved) || pending}
          data-testid="save-limits"
        >
          {pending ? SAVING_LIMITS : SAVE_LIMITS}
        </Button>
        {message === undefined ? null : (
          <p
            role={message.error ? 'alert' : 'status'}
            className={cn('text-xs', message.error ? 'text-danger' : 'text-secondary')}
          >
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
