'use client';

import { Plus } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { Field, TextInput } from '../../(onboarding)/onboarding/fields.tsx';
import { addCompetitorAction } from './actions.ts';
import {
  ADD,
  ADDING,
  ADD_COMPETITOR,
  ADD_DIALOG_TITLE,
  CANCEL,
  COMPETITOR_URL_LABEL,
  LIMIT_REACHED,
  URL_PLACEHOLDER,
  addDialogSub,
  usedLine,
} from './copy.ts';

/**
 * "Add competitor" after onboarding (S10c settings; also on /competitors). The button is disabled
 * at the limit, with the count beside it. The server checks the address, duplicates and the limit
 * again; the refreshed page shows the new competitor as not scanned.
 */
export function AddCompetitor({
  count,
  limit,
}: {
  readonly count: number;
  readonly limit: number;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();
  const full = count >= limit;

  /** Closes the dialog; the next open starts with an empty field. */
  const close = (): void => {
    setOpen(false);
    setUrl('');
    setError(undefined);
  };

  const submit = (): void => {
    if (url.trim() === '' || pending) return;
    startTransition(async () => {
      const result = await addCompetitorAction(url);
      if (result.ok) {
        close();
      } else {
        setError(result.message);
      }
    });
  };

  return (
    <div className="flex items-center gap-3">
      <span className="font-mono text-xs text-tertiary" data-testid="competitors-used">
        {full ? LIMIT_REACHED : usedLine(count, limit)}
      </span>
      <Button
        type="button"
        size="sm"
        disabled={full}
        data-testid="add-competitor"
        onClick={() => setOpen(true)}
      >
        <Plus aria-hidden="true" />
        {ADD_COMPETITOR}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (pending) return;
          if (next) setOpen(true);
          else close();
        }}
      >
        <DialogContent>
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="grid gap-1">
              <DialogTitle>{ADD_DIALOG_TITLE}</DialogTitle>
              <DialogDescription>{addDialogSub(count, limit)}</DialogDescription>
            </div>
            <Field id="add-competitor-url" label={COMPETITOR_URL_LABEL} error={error}>
              <TextInput
                id="add-competitor-url"
                inputMode="url"
                placeholder={URL_PLACEHOLDER}
                value={url}
                invalid={error !== undefined}
                // Focus goes to the field the operator just asked for.
                autoFocus
                onChange={(e) => {
                  setUrl(e.target.value);
                  setError(undefined);
                }}
              />
            </Field>
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={pending} onClick={close}>
                {CANCEL}
              </Button>
              <Button type="submit" disabled={pending || url.trim() === ''}>
                {pending ? ADDING : ADD}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
