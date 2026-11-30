'use client';

import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { cn } from '@/lib/cn.ts';
import { normaliseCompetitor } from '@/onboarding/domain.ts';
import type { OnboardingDraft } from '@/onboarding/draft.ts';
import { MAX_UPLOAD_FILES } from '@/uploads/limits.ts';
import {
  CHOOSE_FILES,
  DOCUMENTS_LABEL,
  PROMOTIONS_URL_INVALID,
  PROMOTIONS_URL_LABEL,
  REMOVE,
  SETUP_SUB,
  SETUP_TITLE,
  TOO_MANY_FILES,
  UPLOADING,
  UPLOAD_FAILED,
  UPLOAD_LIMITS,
  UPLOAD_NOTHING_READ,
  URL_PLACEHOLDER,
  WEBSITE_NOT_YET,
  WEBSITE_QUESTION,
  WEBSITE_YES,
} from './copy.ts';
import { Field, StepHeader, TextInput } from './fields.tsx';
import {
  type Update,
  formatSize,
  promotionsUrlError,
  setHasWebsite,
  withoutPromotionsUrl,
} from './steps.ts';

const ACCEPT = '.pdf,.docx,.txt,.csv,.xlsx';

interface Refused {
  readonly name: string;
  readonly error: string;
}

/** Stages one file on the server (one request per file). The bytes never enter the draft. */
async function upload(file: File): Promise<{ id: string; name: string; size: number } | Refused> {
  const body = new FormData();
  body.append('file', file);
  try {
    const response = await fetch('/api/onboarding/files', { method: 'POST', body });
    const json = (await response.json().catch(() => ({}))) as {
      id?: unknown;
      name?: unknown;
      size?: unknown;
      error?: unknown;
    };
    if (
      response.ok &&
      typeof json.id === 'string' &&
      typeof json.name === 'string' &&
      typeof json.size === 'number'
    ) {
      return { id: json.id, name: json.name, size: json.size };
    }
    return { name: file.name, error: typeof json.error === 'string' ? json.error : UPLOAD_FAILED };
  } catch {
    return { name: file.name, error: UPLOAD_FAILED };
  }
}

/** Step 2: the website question, the promotions page and document upload (spec §5.2). */
export function StepSetup({
  draft,
  update,
  showErrors = false,
  onUpload,
}: {
  readonly draft: OnboardingDraft;
  readonly update: Update;
  readonly showErrors?: boolean;
  /** Called with +1 when an upload starts and -1 when it ends, so the wizard can wait for it. */
  readonly onUpload?: (change: 1 | -1) => void;
}) {
  const [uploading, setUploading] = useState<readonly { key: number; name: string }[]>([]);
  const [refused, setRefused] = useState<readonly Refused[]>([]);
  const [urlTouched, setUrlTouched] = useState(false);
  const nextKey = useRef(0);

  const slotsLeft = MAX_UPLOAD_FILES - draft.files.length - uploading.length;
  const urlInvalid = (showErrors || urlTouched) && promotionsUrlError(draft);

  const choose = (chosen: readonly File[]): void => {
    const accepted = chosen.slice(0, Math.max(slotsLeft, 0));
    setRefused(chosen.slice(accepted.length).map((f) => ({ name: f.name, error: TOO_MANY_FILES })));
    for (const file of accepted) {
      const key = nextKey.current++;
      setUploading((list) => [...list, { key, name: file.name }]);
      onUpload?.(1);
      void upload(file).then((result) => {
        onUpload?.(-1);
        setUploading((list) => list.filter((u) => u.key !== key));
        if ('error' in result) setRefused((list) => [...list, result]);
        else update((d) => ({ ...d, files: [...d.files, result] }));
      });
    }
  };

  const remove = (id: string): void => {
    // A file the server cannot delete now is removed with the rest of staging after 3 days.
    void fetch(`/api/onboarding/files/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(
      () => undefined,
    );
    update((d) => ({ ...d, files: d.files.filter((f) => f.id !== id) }));
  };

  return (
    <div className="grid gap-6">
      <StepHeader title={SETUP_TITLE} sub={SETUP_SUB} />
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-xs font-medium text-secondary">{WEBSITE_QUESTION}</legend>
        {(
          [
            [true, WEBSITE_YES],
            [false, WEBSITE_NOT_YET],
          ] as const
        ).map(([value, label]) => (
          <label
            key={label}
            className="inline-flex cursor-pointer items-center gap-2 text-sm text-primary"
          >
            <input
              type="radio"
              name="has-website"
              checked={draft.hasWebsite === value}
              onChange={() => update((d) => setHasWebsite(d, value))}
              className="size-3.5 accent-accent"
            />
            {label}
          </label>
        ))}
      </fieldset>
      {draft.hasWebsite === true ? (
        <Field
          id="setup-promotions-url"
          label={PROMOTIONS_URL_LABEL}
          error={urlInvalid ? PROMOTIONS_URL_INVALID : undefined}
        >
          <TextInput
            id="setup-promotions-url"
            type="url"
            inputMode="url"
            placeholder={URL_PLACEHOLDER}
            value={draft.promotionsUrl ?? ''}
            invalid={urlInvalid}
            onChange={(e) => {
              const promotionsUrl = e.target.value;
              update((d) => ({ ...d, promotionsUrl }));
            }}
            onBlur={() => {
              setUrlTouched(true);
              update((d) => {
                const text = d.promotionsUrl?.trim() ?? '';
                if (text === '') return withoutPromotionsUrl(d);
                const parsed = normaliseCompetitor(text);
                return parsed.ok ? { ...d, promotionsUrl: parsed.url } : d;
              });
            }}
            className="max-w-md"
          />
        </Field>
      ) : null}
      <div className="grid gap-1.5">
        <p className="text-xs font-medium text-secondary">{DOCUMENTS_LABEL}</p>
        <div className="flex items-center gap-3">
          <input
            id="setup-files"
            type="file"
            multiple
            accept={ACCEPT}
            disabled={slotsLeft <= 0}
            className="peer sr-only"
            onChange={(e) => {
              choose([...(e.target.files ?? [])]);
              e.target.value = '';
            }}
          />
          <label
            htmlFor="setup-files"
            className={cn(
              'inline-flex h-8 items-center rounded-sm border border-default bg-surface px-3 text-sm font-medium text-primary transition-colors duration-150 ease-out peer-focus-visible:border-accent peer-focus-visible:outline-2 peer-focus-visible:outline-accent',
              slotsLeft <= 0 ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-elevated',
            )}
          >
            {CHOOSE_FILES}
          </label>
          <p className="text-xs text-tertiary">{UPLOAD_LIMITS}</p>
        </div>
        <p className="text-xs text-tertiary">{UPLOAD_NOTHING_READ}</p>
        {draft.files.length + uploading.length + refused.length === 0 ? null : (
          <ul className="grid max-w-md gap-1">
            {draft.files.map((file) => (
              <li
                key={file.id}
                className="flex h-8 items-center gap-3 rounded-sm border border-subtle bg-surface px-2.5 text-sm"
              >
                <span className="truncate text-primary">{file.name}</span>
                <span className="font-mono text-xs text-tertiary">{formatSize(file.size)}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="ml-auto"
                  aria-label={`${REMOVE} ${file.name}`}
                  onClick={() => remove(file.id)}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
            {uploading.map((u) => (
              <li
                key={`uploading-${String(u.key)}`}
                className="flex h-8 items-center gap-3 rounded-sm border border-subtle bg-surface px-2.5 text-sm"
              >
                <span className="truncate text-secondary">{u.name}</span>
                <span className="text-xs text-tertiary">{UPLOADING}</span>
              </li>
            ))}
            {refused.map((r, i) => (
              <li key={`refused-${String(i)}`} role="alert" className="grid px-2.5 text-xs">
                <span className="truncate text-secondary">{r.name}</span>
                <span className="text-danger">{r.error}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
