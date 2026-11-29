import { isRouteErrorResponse, useRouteError } from 'react-router';

import { ErrorState } from '@/components/ErrorState';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

import { NotFoundPage } from './NotFoundPage';

/** Error boundary for every route: a crash shows this instead of a blank screen. */
export function RouteErrorPage() {
  const error = useRouteError();
  useDocumentTitle('Error');

  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  return (
    <main className="px-8 py-10">
      <ErrorState
        title="This screen failed to load"
        message="An unexpected error occurred. Reloading usually helps; your saved pages are safe."
        onRetry={() => {
          window.location.reload();
        }}
      />
    </main>
  );
}
