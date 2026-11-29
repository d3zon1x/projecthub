import { Navigate, Outlet } from 'react-router';

import { useAuth } from '../hooks/useAuth';

/** Layout route for the sign-in and registration pages: signed-in users go to their projects. */
export function GuestOnly() {
  const { login } = useAuth();
  return login === null ? <Outlet /> : <Navigate to="/" replace />;
}
