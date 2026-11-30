import { useEffect, type RefObject } from 'react';

/** After a failed submit, move focus to the first field with an error so it is read out and can be fixed. */
export function useFocusFirstError(form: RefObject<HTMLFormElement | null>, errors: object): void {
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [form, errors]);
}
