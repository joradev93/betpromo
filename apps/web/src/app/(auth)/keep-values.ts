import { type FormEvent, startTransition } from 'react';

/**
 * Submits an auth form without the form reset React applies to `<form action>`: after a refused
 * log-in or sign-up the typed email and password stay in their fields, so a typo can be fixed
 * instead of everything typed again.
 */
export function keepValuesOnSubmit(
  dispatch: (data: FormData) => void,
): (event: FormEvent<HTMLFormElement>) => void {
  return (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => dispatch(data));
  };
}
