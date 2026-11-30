'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import type { OnboardingDraft } from '@/onboarding/draft.ts';
import {
  ADD,
  COMPETITORS_TITLE,
  COMPETITOR_URL_LABEL,
  LIMIT_REACHED,
  NEW_SITE,
  READY_TO_SCAN,
  REMOVE,
  URL_PLACEHOLDER,
  competitorsSub,
  usedLine,
} from './copy.ts';
import { Field, StepHeader, TextInput } from './fields.tsx';
import { type DomainStatus, type Update, addCompetitor } from './steps.ts';

/**
 * Step 3: competitor promotion pages as domain chips (spec §5.2). `statuses` comes from the
 * wizard's debounced lookup; a domain without a known status shows no claim either way.
 */
export function StepCompetitors({
  draft,
  update,
  limit,
  statuses,
}: {
  readonly draft: OnboardingDraft;
  readonly update: Update;
  readonly limit: number;
  readonly statuses: Readonly<Record<string, DomainStatus>>;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const full = draft.competitors.length >= limit;

  const add = (): void => {
    if (text.trim() === '') return;
    const result = addCompetitor(draft, text, limit);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    update(() => result.draft);
    setText('');
    setError(undefined);
  };

  return (
    <div className="grid gap-6">
      <StepHeader title={COMPETITORS_TITLE} sub={competitorsSub(limit)} />
      {draft.competitors.length === 0 ? null : (
        <ul className="flex flex-wrap gap-2">
          {draft.competitors.map((c) => {
            const status = statuses[c.domain] ?? 'unknown';
            return (
              <li
                key={c.domain}
                data-domain={c.domain}
                className="inline-flex h-8 items-center gap-2 rounded-sm border border-default bg-surface pl-2.5 pr-1 text-sm"
              >
                <span className="font-mono text-primary">{c.domain}</span>
                {status === 'ready' ? <Badge variant="accent">{READY_TO_SCAN}</Badge> : null}
                {status === 'new' ? <Badge>{NEW_SITE}</Badge> : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  aria-label={`${REMOVE} ${c.domain}`}
                  onClick={() =>
                    update((d) => ({
                      ...d,
                      competitors: d.competitors.filter((x) => x.domain !== c.domain),
                    }))
                  }
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Field
        id="competitor-url"
        label={COMPETITOR_URL_LABEL}
        hint={full ? LIMIT_REACHED : undefined}
        error={error}
      >
        <div className="flex max-w-md gap-2">
          <TextInput
            id="competitor-url"
            inputMode="url"
            placeholder={URL_PLACEHOLDER}
            value={text}
            disabled={full}
            invalid={error !== undefined}
            onChange={(e) => {
              setText(e.target.value);
              setError(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
            className="flex-1"
          />
          <Button type="button" variant="secondary" disabled={full} onClick={add}>
            {ADD}
          </Button>
        </div>
      </Field>
      <p className="font-mono text-xs text-tertiary">{usedLine(draft.competitors.length, limit)}</p>
    </div>
  );
}
