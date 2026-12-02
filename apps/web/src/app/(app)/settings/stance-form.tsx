'use client';

import type { Stance } from '@betpromo/generation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { cn } from '@/lib/cn.ts';
import { STANCE_HINT, STANCE_TEXT } from '../generate/copy.ts';
import { saveStanceAction } from './actions.ts';
import { SAVE, SAVED } from './copy.ts';

const STANCES: readonly Stance[] = ['conservative', 'aggressive'];

/**
 * The counter-offer stance (S10h spec §7.5; it was on the generate form): how far a generated
 * draft leans against competitor values. Save is enabled only for a change.
 */
export function StanceForm({ saved }: { readonly saved: Stance }) {
  const [stance, setStance] = useState<Stance>(saved);
  const [message, setMessage] = useState<{ text: string; error: boolean } | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  const save = (): void => {
    startTransition(async () => {
      const result = await saveStanceAction(stance);
      setMessage(result.ok ? { text: SAVED, error: false } : { text: result.message, error: true });
    });
  };

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <fieldset className="grid gap-2">
        <legend className="sr-only">Stance</legend>
        <div className="flex h-9 w-fit overflow-hidden rounded-sm border border-default">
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
                disabled={pending}
                onChange={() => {
                  setStance(s);
                  setMessage(undefined);
                }}
                className="sr-only"
              />
              {STANCE_TEXT[s]}
            </label>
          ))}
        </div>
        <p className="text-small text-tertiary">{STANCE_HINT[stance]}</p>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" submitting={pending} disabled={stance === saved}>
          {SAVE}
        </Button>
        {message === undefined ? null : (
          <p
            role={message.error ? 'alert' : 'status'}
            className={cn('text-small', message.error ? 'text-danger' : 'text-secondary')}
          >
            {message.text}
          </p>
        )}
      </div>
    </form>
  );
}
