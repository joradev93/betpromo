'use client';

import { MVP_PRODUCTS, PRODUCTS, type Product } from '@betpromo/domain';
import { useState } from 'react';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { COMPLIANCE_REVIEW } from '@/lib/features.ts';
import type { OnboardingDraft } from '@/onboarding/draft.ts';
import { productsLine } from '@/onboarding/products-line.ts';
import { cn } from '@/lib/cn.ts';
import {
  ADD,
  ADD_LICENCE,
  COMPANY_LABEL,
  COMPANY_REQUIRED,
  KNOWN_LICENCES,
  LICENCES_LABEL,
  OTHER_LICENCE_LABEL,
  PRODUCTS_LABEL,
  PRODUCT_LABEL,
  PROFILE_SUB,
  PROFILE_TITLE,
  REGION_LABEL,
  REGION_REQUIRED,
} from './copy.ts';
import { Field, StepHeader, TextInput, Toggle } from './fields.tsx';
import { type Update, addLicence, toggleLicence, toggleProduct } from './steps.ts';

const selectable = (p: Product): boolean => (MVP_PRODUCTS as readonly Product[]).includes(p);

/** Step 1: company, region, licences (only with the compliance review) and products (spec §5.2). */
export function StepProfile({
  draft,
  update,
  showErrors = false,
  askLicences = COMPLIANCE_REVIEW,
}: {
  readonly draft: OnboardingDraft;
  readonly update: Update;
  /** The operator pressed Continue: name what is missing. */
  readonly showErrors?: boolean;
  /** Licences are asked only for the compliance review (lib/features.ts). */
  readonly askLicences?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [other, setOther] = useState('');
  const [otherError, setOtherError] = useState<string | undefined>(undefined);

  const companyMissing = showErrors && (draft.company ?? '').trim() === '';
  const regionMissing = showErrors && (draft.region ?? '').trim() === '';
  const productsMissing = showErrors && draft.products.length === 0;
  const custom = draft.licences.filter((l) => !(KNOWN_LICENCES as readonly string[]).includes(l));

  const addOther = (): void => {
    if (other.trim() === '') return;
    const added = addLicence(draft, other);
    if (!added.ok) {
      setOtherError(added.message);
      return;
    }
    const typed = other;
    update((d) => {
      const next = addLicence(d, typed);
      return next.ok ? next.draft : d;
    });
    setOther('');
    setOtherError(undefined);
    setAdding(false);
  };

  return (
    <div className="grid gap-6">
      <StepHeader title={PROFILE_TITLE} sub={PROFILE_SUB} />
      <Field
        id="profile-company"
        label={COMPANY_LABEL}
        error={companyMissing ? COMPANY_REQUIRED : undefined}
      >
        <TextInput
          id="profile-company"
          autoComplete="organization"
          maxLength={200}
          value={draft.company ?? ''}
          invalid={companyMissing}
          onChange={(e) => {
            const company = e.target.value;
            update((d) => ({ ...d, company }));
          }}
        />
      </Field>
      <Field
        id="profile-region"
        label={REGION_LABEL}
        error={regionMissing ? REGION_REQUIRED : undefined}
      >
        <TextInput
          id="profile-region"
          maxLength={100}
          value={draft.region ?? ''}
          invalid={regionMissing}
          onChange={(e) => {
            const region = e.target.value;
            update((d) => ({ ...d, region }));
          }}
        />
      </Field>
      {askLicences ? (
        <div className="grid gap-1.5">
          <p className="text-xs font-medium text-secondary">{LICENCES_LABEL}</p>
          <div className="flex flex-wrap items-center gap-2">
            {[...KNOWN_LICENCES, ...custom].map((licence) => (
              <Toggle
                key={licence}
                pressed={draft.licences.includes(licence)}
                onToggle={() => update((d) => toggleLicence(d, licence))}
              >
                {licence}
              </Toggle>
            ))}
            {adding ? null : (
              <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(true)}>
                {ADD_LICENCE}
              </Button>
            )}
          </div>
          {adding ? (
            <div className="grid max-w-sm gap-1.5">
              <label htmlFor="profile-other-licence" className="text-xs font-medium text-secondary">
                {OTHER_LICENCE_LABEL}
              </label>
              <div className="flex gap-2">
                <TextInput
                  id="profile-other-licence"
                  maxLength={60}
                  value={other}
                  invalid={otherError !== undefined}
                  // Focus goes to the field the operator just asked for.
                  autoFocus
                  onChange={(e) => {
                    setOther(e.target.value);
                    setOtherError(undefined);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addOther();
                    }
                  }}
                  className="flex-1"
                />
                <Button type="button" variant="secondary" onClick={addOther}>
                  {ADD}
                </Button>
              </div>
              {otherError === undefined ? null : (
                <p id="profile-other-licence-error" role="alert" className="text-xs text-danger">
                  {otherError}
                </p>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-xs font-medium text-secondary">{PRODUCTS_LABEL}</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {PRODUCTS.map((product) => {
            const id = `product-${product}`;
            if (!selectable(product)) {
              return (
                <SoonBadge key={product}>
                  <label
                    htmlFor={id}
                    className="inline-flex items-center gap-2 text-sm text-secondary"
                  >
                    <input id={id} type="checkbox" disabled className="size-3.5 accent-accent" />
                    {PRODUCT_LABEL[product]}
                  </label>
                </SoonBadge>
              );
            }
            return (
              <label
                key={product}
                htmlFor={id}
                className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary"
              >
                <input
                  id={id}
                  type="checkbox"
                  checked={draft.products.includes(product)}
                  onChange={() => update((d) => toggleProduct(d, product))}
                  className="size-3.5 accent-accent"
                />
                {PRODUCT_LABEL[product]}
              </label>
            );
          })}
        </div>
        <p
          aria-live="polite"
          className={cn('text-xs', productsMissing ? 'text-danger' : 'text-tertiary')}
        >
          {productsLine(draft.products)}
        </p>
      </fieldset>
    </div>
  );
}
