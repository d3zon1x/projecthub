import { Navigate, Outlet, useLocation } from 'react-router';

import { useAuth } from '../hooks/useAuth';
import { redirectTarget } from '../lib/redirect';

/**
 * Layout route for the sign-in and registration pages. As soon as the user is signed in it sends
 * them on to the page they originally wanted (or their projects).
 */
export function GuestOnly() {
  const { login } = useAuth();
  const location = useLocation();
  return login === null ? <Outlet /> : <Navigate to={redirectTarget(location.state)} replace />;
}
