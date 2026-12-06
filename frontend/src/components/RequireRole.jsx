// Protects a screen.
// - Not signed in → go to the sign-in page, and come back here afterwards.
// - Signed in with the wrong role → "not allowed" message.
// The back end checks the same thing again; this only gives a nicer experience.
import { Link, Navigate, useLocation } from 'react-router';
import { useAuth } from '../auth.jsx';
import { Loading } from './Status.jsx';

export default function RequireRole({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loading />;

  if (!user) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/signin?next=${next}`} replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="card">
        <h1>Not allowed</h1>
        <p>Your account can't open this page.</p>
        <Link className="btn btn-secondary" to={homeFor(user)}>Go back</Link>
      </div>
    );
  }

  return children;
}

// Where each role starts after signing in.
// eslint-disable-next-line react-refresh/only-export-components
export function homeFor(user) {
  return user?.role === 'PLAYER' || !user ? '/find' : '/manage/bookings';
}

// Only allow "next" links inside our own site (stops redirects to other websites).
// eslint-disable-next-line react-refresh/only-export-components
export function safeNext(next) {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  return next;
}
