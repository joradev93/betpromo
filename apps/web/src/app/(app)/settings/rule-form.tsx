'use client';

import { verticalLabel } from '@betpromo/alert/format';
import type { Vertical } from '@betpromo/domain';
import type { ReactNode } from 'react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { cn } from '@/lib/cn.ts';
import { defaultRuleText } from '@/own-rules/default-text.ts';
import type {
  BasisChoice,
  FieldOption,
  FormErrors,
  RuleForm,
  RuleKind,
  ScopeChoice,
} from '@/own-rules/kinds.ts';
import {
  BASIS_OPTIONS,
  KIND_HELP,
  KIND_LABEL,
  KIND_PLACEHOLDER,
  RULE_KINDS,
  SCOPE_OPTIONS,
  SEVERITY_LABEL,
} from '@/own-rules/kinds.ts';
import { keepNumber } from '@/own-rules/number-input.ts';
import {
  Field,
  INPUT_CLASS,
  SELECT_CLASS,
  TextInput,
} from '../../(onboarding)/onboarding/fields.tsx';
import { saveOwnRuleAction } from './actions.ts';
import {
  ADD_RULE_TITLE,
  ALL_PRODUCTS,
  BASIS_FIELD,
  CANCEL,
  DOCUMENT_FIELD,
  DOCUMENT_PLACEHOLDER,
  EDIT_RULE_TITLE,
  FIELDS_FIELD,
  FIELDS_HINT,
  IF_FIELD,
  IF_PLACEHOLDER,
  KIND_FIELD,
  MAX_FIELD,
  MAX_HINT,
  MAX_UNIT,
  PHRASES_FIELD,
  PHRASES_HINT,
  POLICY_HINT,
  PRODUCTS_FIELD,
  RULE_FORM_SUB,
  RULE_TEXT_FIELD,
  SAVE_RULE,
  SAVING,
  SCOPE_FIELD,
  SCOPE_HINT,
  SEVERITY_TITLE,
  SOME_PRODUCTS,
  THEN_FIELD,
  THEN_HINT,
  URL_FIELD,
  URL_PLACEHOLDER,
  noLongerOffered,
} from './copy.ts';
import type { ProductOption } from './own-rules.tsx';

/** Every input of every kind, so switching the kind keeps what was typed. */
export interface Draft {
  kind: RuleKind;
  text: string;
  /**
   * The text is the operator's: typed by them, or the stored text of a rule being edited. Until
   * then it is the default sentence and follows the values (backlog item 4).
   */
  textIsOwn: boolean;
  products: 'all' | readonly Vertical[];
  severity: 'hard' | 'soft';
  document: string;
  url: string;
  max: string;
  basis: BasisChoice;
  scope: ScopeChoice;
  fields: readonly string[];
  phrases: string;
  ifField: string;
  then: readonly string[];
}

/** The form's inputs: a stored rule's, or a new rule's with its default text. */
export function draftOf(form: RuleForm | undefined): Draft {
  const draft: Draft = {
    kind: form?.kind ?? 'max_wagering',
    text: form?.text ?? '',
    textIsOwn: form !== undefined,
    products: form?.products ?? 'all',
    severity: form?.severity ?? 'hard',
    document: form?.document ?? '',
    url: form?.url ?? '',
    max: '',
    basis: '',
    scope: '',
    fields: [],
    phrases: '',
    ifField: '',
    then: [],
  };
  switch (form?.kind) {
    case 'max_wagering':
      return { ...draft, max: form.max, basis: form.basis, scope: form.scope };
    case 'required_field':
      return { ...draft, fields: form.fields };
    case 'prohibited_phrase':
      return { ...draft, phrases: form.phrases.join('\n') };
    case 'conditional_field':
      return { ...draft, ifField: form.if, then: form.then };
    default:
      // A new rule starts as maximum wagering with no limit yet: its default text is empty.
      return draft;
  }
}

/**
 * One change to the inputs. Typing in the text box makes the text the operator's; emptying it
 * gives it back to the default. Any other change rewrites a text that is not theirs from the new
 * values.
 */
export function changeDraft(d: Draft, patch: Partial<Omit<Draft, 'textIsOwn'>>): Draft {
  const next = { ...d, ...patch };
  if (patch.text !== undefined && patch.text.trim() !== '') return { ...next, textIsOwn: true };
  if (patch.text !== undefined) return { ...next, textIsOwn: false };
  return next.textIsOwn ? next : { ...next, text: defaultRuleText(formOf(next)) };
}

/** The draft as the form the server action takes: only the inputs of its kind. */
export function formOf(d: Draft): RuleForm {
  const common = {
    text: d.text,
    products: d.products,
    severity: d.severity,
    document: d.document,
    url: d.url,
  };
  switch (d.kind) {
    case 'max_wagering':
      return { ...common, kind: d.kind, max: d.max, basis: d.basis, scope: d.scope };
    case 'required_field':
      return { ...common, kind: d.kind, fields: d.fields };
    case 'prohibited_phrase':
      return { ...common, kind: d.kind, phrases: d.phrases.split('\n') };
    case 'conditional_field':
      return { ...common, kind: d.kind, if: d.ifField, then: d.then };
    case 'terms_reachable':
      return { ...common, kind: d.kind };
  }
}

const toggled = <T,>(list: readonly T[], item: T): T[] =>
  list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

/** A group of checkboxes under one label, with its hint and error. */
function Checks({
  id,
  label,
  hint,
  error,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly error?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <fieldset
      className="grid gap-1.5"
      aria-describedby={error === undefined ? undefined : `${id}-error`}
    >
      <legend className="mb-1.5 text-xs font-medium text-secondary">{label}</legend>
      {children}
      {hint === undefined ? null : <p className="text-xs text-tertiary">{hint}</p>}
      {error === undefined ? null : (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function Check({
  checked,
  disabled,
  onChange,
  children,
}: {
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange: () => void;
  readonly children: ReactNode;
}) {
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer items-center gap-2 text-sm text-primary',
        disabled === true && 'cursor-not-allowed text-tertiary',
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="size-3.5 accent-accent"
      />
      {children}
    </label>
  );
}

function FieldChecks({
  options,
  selected,
  exclude,
  onToggle,
}: {
  readonly options: readonly FieldOption[];
  readonly selected: readonly string[];
  readonly exclude?: string;
  readonly onToggle: (field: string) => void;
}) {
  return (
    <div className="grid max-h-48 grid-cols-3 items-start gap-x-4 gap-y-1.5 overflow-y-auto rounded-sm border border-subtle p-3">
      {options
        .filter((o) => o.field !== exclude)
        .map((o) => (
          <Check
            key={o.field}
            checked={selected.includes(o.field)}
            onChange={() => onToggle(o.field)}
          >
            {o.label}
          </Check>
        ))}
    </div>
  );
}

/** Under the kind picker: what the rule checks, one example, and when it is not checked. */
export function KindHelpBlock({ kind }: { readonly kind: RuleKind }) {
  const help = KIND_HELP[kind];
  return (
    <div
      id="rule-kind-help"
      data-testid="rule-kind-help"
      className="grid gap-1 rounded-sm bg-elevated px-3 py-2 text-xs text-secondary"
    >
      <p>{help.checks}</p>
      <p>{help.example}</p>
      <p>{help.notChecked}</p>
    </div>
  );
}

/** Highest wagering: digits and one decimal point only, typed or pasted; the "x" sits outside. */
export function MaxInput({
  value,
  invalid,
  onChange,
}: {
  readonly value: string;
  readonly invalid?: boolean;
  readonly onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <TextInput
        id="rule-max"
        inputMode="decimal"
        autoComplete="off"
        placeholder="35"
        value={value}
        invalid={invalid === true}
        className="w-24"
        onChange={(e) => onChange(keepNumber(e.target.value, value))}
      />
      <span className="text-sm text-secondary">{MAX_UNIT}</span>
    </div>
  );
}

/**
 * The products the form offers: the operator's, and, when editing, a product taken out of the mix
 * after the rule was saved, named as no longer offered. It stays ticked, so the rule can be saved
 * as it is or the product unticked.
 */
export function productOptionsFor(
  initial: RuleForm | undefined,
  products: readonly ProductOption[],
): readonly ProductOption[] {
  const kept = initial === undefined || initial.products === 'all' ? [] : initial.products;
  return [
    ...products,
    ...kept
      .filter((v) => !products.some((p) => p.value === v))
      .map((v) => ({ value: v, label: noLongerOffered(verticalLabel(v)) })),
  ];
}

/**
 * The add / edit dialog of an own rule. One form whose inputs change with the kind; every label
 * is plain words. The server checks the form again and answers with errors per input.
 */
export function RuleDialog({
  id,
  initial,
  fieldOptions,
  products,
  onClose,
}: {
  readonly id: string | undefined;
  readonly initial: RuleForm | undefined;
  readonly fieldOptions: readonly FieldOption[];
  readonly products: readonly ProductOption[];
  readonly onClose: (notice?: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(initial));
  const [errors, setErrors] = useState<FormErrors>({});
  const [pending, startTransition] = useTransition();
  const set = (patch: Partial<Omit<Draft, 'textIsOwn'>>): void => {
    setDraft((d) => changeDraft(d, patch));
  };

  const submit = (): void => {
    if (pending) return;
    startTransition(async () => {
      const result = await saveOwnRuleAction(id, formOf(draft));
      if (result.ok) onClose(result.notice);
      else setErrors(result.errors ?? { form: result.message });
    });
  };

  const selectedProducts = draft.products === 'all' ? [] : draft.products;
  const productOptions = productOptionsFor(initial, products);

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
    >
      <DialogContent width="content" className="max-h-[90vh] overflow-y-auto">
        <form
          className="grid gap-4"
          data-testid="rule-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-1">
            <DialogTitle>{id === undefined ? ADD_RULE_TITLE : EDIT_RULE_TITLE}</DialogTitle>
            <DialogDescription>{RULE_FORM_SUB}</DialogDescription>
          </div>

          <Field id="rule-kind" label={KIND_FIELD}>
            <select
              id="rule-kind"
              aria-describedby="rule-kind-help"
              className={cn(SELECT_CLASS, 'w-full min-w-0')}
              value={draft.kind}
              onChange={(e) => {
                set({ kind: e.target.value as RuleKind });
                setErrors({});
              }}
            >
              {RULE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
            <KindHelpBlock kind={draft.kind} />
          </Field>

          <Field id="rule-text" label={RULE_TEXT_FIELD} error={errors.text}>
            <TextInput
              id="rule-text"
              placeholder={KIND_PLACEHOLDER[draft.kind]}
              value={draft.text}
              invalid={errors.text !== undefined}
              autoFocus
              onChange={(e) => set({ text: e.target.value })}
            />
          </Field>

          {draft.kind === 'max_wagering' ? (
            <div className="grid grid-cols-2 gap-4">
              <Field id="rule-max" label={MAX_FIELD} hint={MAX_HINT} error={errors.max}>
                <MaxInput
                  value={draft.max}
                  invalid={errors.max !== undefined}
                  onChange={(max) => set({ max })}
                />
              </Field>
              <div />
              <Field id="rule-basis" label={BASIS_FIELD}>
                <select
                  id="rule-basis"
                  className={cn(SELECT_CLASS, 'w-full min-w-0')}
                  value={draft.basis}
                  onChange={(e) => set({ basis: e.target.value as BasisChoice })}
                >
                  {BASIS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field id="rule-scope" label={SCOPE_FIELD}>
                <select
                  id="rule-scope"
                  className={cn(SELECT_CLASS, 'w-full min-w-0')}
                  value={draft.scope}
                  onChange={(e) => set({ scope: e.target.value as ScopeChoice })}
                >
                  {SCOPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="col-span-2 -mt-2 text-xs text-tertiary">{SCOPE_HINT}</p>
            </div>
          ) : null}

          {draft.kind === 'required_field' ? (
            <Checks id="rule-fields" label={FIELDS_FIELD} hint={FIELDS_HINT} error={errors.fields}>
              <FieldChecks
                options={fieldOptions}
                selected={draft.fields}
                onToggle={(f) => set({ fields: toggled(draft.fields, f) })}
              />
            </Checks>
          ) : null}

          {draft.kind === 'prohibited_phrase' ? (
            <Field
              id="rule-phrases"
              label={PHRASES_FIELD}
              hint={PHRASES_HINT}
              error={errors.phrases}
            >
              <textarea
                id="rule-phrases"
                rows={4}
                value={draft.phrases}
                aria-invalid={errors.phrases !== undefined ? true : undefined}
                onChange={(e) => set({ phrases: e.target.value })}
                className={cn(
                  INPUT_CLASS,
                  'h-auto py-2',
                  errors.phrases !== undefined && 'border-danger/60',
                )}
              />
            </Field>
          ) : null}

          {draft.kind === 'conditional_field' ? (
            <>
              <Field id="rule-if" label={IF_FIELD} error={errors.if}>
                <select
                  id="rule-if"
                  className={cn(
                    SELECT_CLASS,
                    'w-full min-w-0',
                    errors.if !== undefined && 'border-danger/60',
                  )}
                  value={draft.ifField}
                  onChange={(e) =>
                    set({
                      ifField: e.target.value,
                      then: draft.then.filter((f) => f !== e.target.value),
                    })
                  }
                >
                  <option value="">{IF_PLACEHOLDER}</option>
                  {fieldOptions.map((o) => (
                    <option key={o.field} value={o.field}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Checks id="rule-then" label={THEN_FIELD} hint={THEN_HINT} error={errors.then}>
                <FieldChecks
                  options={fieldOptions}
                  selected={draft.then}
                  exclude={draft.ifField}
                  onToggle={(f) => set({ then: toggled(draft.then, f) })}
                />
              </Checks>
            </>
          ) : null}

          <Checks id="rule-products" label={PRODUCTS_FIELD} error={errors.products}>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary">
                <input
                  type="radio"
                  name="rule-products"
                  checked={draft.products === 'all'}
                  onChange={() => set({ products: 'all' })}
                  className="size-3.5 accent-accent"
                />
                {ALL_PRODUCTS}
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary">
                <input
                  type="radio"
                  name="rule-products"
                  checked={draft.products !== 'all'}
                  onChange={() => set({ products: products.map((p) => p.value) })}
                  className="size-3.5 accent-accent"
                />
                {SOME_PRODUCTS}
              </label>
              {productOptions.map((p) => (
                <Check
                  key={p.value}
                  checked={selectedProducts.includes(p.value)}
                  disabled={draft.products === 'all'}
                  onChange={() => set({ products: toggled(selectedProducts, p.value) })}
                >
                  {p.label}
                </Check>
              ))}
            </div>
          </Checks>

          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 text-xs font-medium text-secondary">{SEVERITY_TITLE}</legend>
            <div className="flex gap-6">
              {(['hard', 'soft'] as const).map((s) => (
                <label
                  key={s}
                  className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary"
                >
                  <input
                    type="radio"
                    name="rule-severity"
                    checked={draft.severity === s}
                    onChange={() => set({ severity: s })}
                    className="size-3.5 accent-accent"
                  />
                  {SEVERITY_LABEL[s]}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-4">
            <Field id="rule-document" label={DOCUMENT_FIELD}>
              <TextInput
                id="rule-document"
                placeholder={DOCUMENT_PLACEHOLDER}
                value={draft.document}
                onChange={(e) => set({ document: e.target.value })}
              />
            </Field>
            <Field id="rule-url" label={URL_FIELD} error={errors.url}>
              <TextInput
                id="rule-url"
                inputMode="url"
                placeholder={URL_PLACEHOLDER}
                value={draft.url}
                invalid={errors.url !== undefined}
                onChange={(e) => set({ url: e.target.value })}
              />
            </Field>
            <p className="col-span-2 -mt-2 text-xs text-tertiary">{POLICY_HINT}</p>
          </div>

          {errors.form === undefined ? null : (
            <p role="alert" className="text-xs text-danger">
              {errors.form}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => onClose()}>
              {CANCEL}
            </Button>
            <Button type="submit" disabled={pending} data-testid="save-rule">
              {pending ? SAVING : SAVE_RULE}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
