import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { COMPLIANCE_REVIEW } from '@/lib/features.ts';
import type { OnboardingDraft } from '@/onboarding/draft.ts';
import {
  CREATE_CTA,
  DRAFT_NOTE,
  EDIT,
  EXTENSION_ROW,
  NO_COMPETITORS,
  NO_DOCUMENTS,
  NO_LICENCES,
  NO_WEBSITE,
  PRODUCT_LABEL,
  REVIEW_SUB,
  REVIEW_TITLE,
  ROW_COMPANY,
  ROW_COMPETITORS,
  ROW_EXTENSION,
  ROW_LICENCES,
  ROW_PRODUCTS,
  ROW_REGION,
  ROW_SOURCES,
  WEBSITE_NOT_ANSWERED,
  WEBSITE_WITHOUT_PAGE,
  countOfLimit,
} from './copy.ts';
import { StepHeader } from './fields.tsx';
import { type ExtensionView, type Step, formatSize } from './steps.ts';

function Row({
  label,
  step,
  locked,
  children,
}: {
  readonly label: string;
  readonly step: Step;
  /** Create is running: the operator stays on this step, so Edit is not a link. */
  readonly locked: boolean;
  readonly children: ReactNode;
}) {
  const name = `${EDIT} ${label.toLowerCase()}`;
  return (
    <div className="grid grid-cols-[160px_1fr_auto] items-start gap-4 border-b border-subtle py-3 last:border-b-0">
      <dt className="text-small text-tertiary">{label}</dt>
      <dd className="grid gap-1 text-sm text-primary">{children}</dd>
      {locked ? (
        <span aria-label={name} aria-disabled="true" className="text-small text-tertiary">
          {EDIT}
        </span>
      ) : (
        <Link
          href={`/onboarding?step=${String(step)}&review=1`}
          className="rounded-sm text-small text-accent-text hover:underline"
          aria-label={name}
        >
          {EDIT}
        </Link>
      )}
    </div>
  );
}

function website(draft: OnboardingDraft): string {
  if (draft.hasWebsite === undefined) return WEBSITE_NOT_ANSWERED;
  if (!draft.hasWebsite) return NO_WEBSITE;
  return draft.promotionsUrl === undefined || draft.promotionsUrl.trim() === ''
    ? WEBSITE_WITHOUT_PAGE
    : draft.promotionsUrl;
}

/** Step 5: every value with an Edit link, the extension row, the draft note and create (§5.2). */
export function StepReview({
  draft,
  limit,
  extension,
  pending,
  uploading = false,
  error,
  onCreate,
  showLicences = COMPLIANCE_REVIEW,
}: {
  readonly draft: OnboardingDraft;
  readonly limit: number;
  readonly extension: ExtensionView;
  readonly pending: boolean;
  /** A file is still being uploaded: create would leave it out, so it waits. */
  readonly uploading?: boolean;
  readonly error?: string | undefined;
  readonly onCreate: () => void;
  /** Licences are asked only for the compliance review (lib/features.ts). */
  readonly showLicences?: boolean;
}) {
  return (
    <div className="grid gap-6">
      <StepHeader title={REVIEW_TITLE} sub={REVIEW_SUB} />
      <dl className="rounded-md bg-surface shadow-card px-5">
        <Row label={ROW_COMPANY} step={1} locked={pending}>
          {draft.company}
        </Row>
        <Row label={ROW_REGION} step={1} locked={pending}>
          {draft.region}
        </Row>
        {showLicences ? (
          <Row label={ROW_LICENCES} step={1} locked={pending}>
            {draft.licences.length === 0 ? (
              <span className="text-tertiary">{NO_LICENCES}</span>
            ) : (
              draft.licences.join(', ')
            )}
          </Row>
        ) : null}
        <Row label={ROW_PRODUCTS} step={1} locked={pending}>
          {draft.products.map((p) => PRODUCT_LABEL[p]).join(', ')}
        </Row>
        <Row label={ROW_SOURCES} step={2} locked={pending}>
          <span className={draft.hasWebsite === true ? 'break-all' : 'text-tertiary'}>
            {website(draft)}
          </span>
          {draft.files.length === 0 ? (
            <span className="text-tertiary">{NO_DOCUMENTS}</span>
          ) : (
            <ul className="grid gap-0.5">
              {draft.files.map((f) => (
                <li key={f.id}>
                  {f.name}{' '}
                  <span className="font-mono text-xs text-tertiary">{formatSize(f.size)}</span>
                </li>
              ))}
            </ul>
          )}
        </Row>
        <Row label={ROW_COMPETITORS} step={3} locked={pending}>
          <span className="font-mono text-xs text-tertiary">
            {countOfLimit(draft.competitors.length, limit)}
          </span>
          {draft.competitors.length === 0 ? (
            <span className="text-tertiary">{NO_COMPETITORS}</span>
          ) : (
            <ul className="grid gap-0.5 font-mono">
              {draft.competitors.map((c) => (
                <li key={c.domain}>{c.domain}</li>
              ))}
            </ul>
          )}
        </Row>
        <Row label={ROW_EXTENSION} step={4} locked={pending}>
          {EXTENSION_ROW[extension]}
        </Row>
      </dl>
      <div className="grid justify-items-start gap-2">
        {error === undefined ? null : (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
        <Button
          type="button"
          submitting={pending}
          disabled={pending || uploading}
          onClick={onCreate}
        >
          {CREATE_CTA}
        </Button>
        <p className="text-xs text-tertiary">{DRAFT_NOTE}</p>
      </div>
    </div>
  );
}
