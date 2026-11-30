import { Navigate, Outlet, useLocation } from 'react-router';

import { useAuth } from '../hooks/useAuth';
import { EmailBanner } from './EmailBanner';
import { SessionExpiredDialog } from './SessionExpiredDialog';

/** Layout route for signed-in pages: others are sent to the sign-in page and brought back afterwards. */
export function RequireAuth() {
  const { user } = useAuth();
  const location = useLocation();

  if (user === null) return <Navigate to="/login" replace state={{ from: location }} />;
  return (
    <div className="flex h-full flex-col">
      <EmailBanner />
      <div className="min-h-0 flex-1 overflow-auto">
        <Outlet />
      </div>
      <SessionExpiredDialog />
    </div>
  );
}
