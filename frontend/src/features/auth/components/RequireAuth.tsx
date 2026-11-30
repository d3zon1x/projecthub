import { Navigate, Outlet, useLocation } from 'react-router';

import { useAuth } from '../hooks/useAuth';
import { SessionExpiredDialog } from './SessionExpiredDialog';

/** Layout route for signed-in pages: others are sent to the sign-in page and brought back afterwards. */
export function RequireAuth() {
  const { user } = useAuth();
  const location = useLocation();

  if (user === null) return <Navigate to="/login" replace state={{ from: location }} />;
  return (
    <>
      <Outlet />
      <SessionExpiredDialog />
    </>
  );
}
