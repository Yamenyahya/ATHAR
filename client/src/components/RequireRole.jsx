import { Navigate, useLocation } from 'react-router-dom';
import { LoadingState } from './StatusMessage.jsx';
import { useAuth } from '../context/AuthContext.jsx';

/* Route guard: sends anonymous visitors to the login page and explains when the role is wrong. */
export default function RequireRole({ roles, children }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <LoadingState label="Checking your session" />;
  if (!user) return <Navigate to="/login" replace state={{ next: location.pathname }} />;
  if (!roles.includes(user.role)) {
    return (
      <div className="status-box status-error" role="alert">
        <h1 className="h4">This page is for {roles.join(' or ')} accounts</h1>
        <p className="mb-0">You are signed in as a {user.role}.</p>
      </div>
    );
  }
  return children;
}
