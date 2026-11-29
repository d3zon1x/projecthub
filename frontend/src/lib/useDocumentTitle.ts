import { useEffect } from 'react';

const APP_NAME = 'ProjectHub';

/** Sets the browser tab title, e.g. "Setup · Team handbook · ProjectHub". */
export function useDocumentTitle(...parts: (string | undefined)[]): void {
  const title = [...parts.filter((part): part is string => Boolean(part)), APP_NAME].join(' · ');
  useEffect(() => {
    document.title = title;
  }, [title]);
}
