// The frame around every app screen: header with logo and menu, then the page.
import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth.jsx';
import { api } from '../api.js';
import ErrorBoundary from './ErrorBoundary.jsx';

export default function Layout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  async function handleSignOut() {
    await signOut();
    navigate('/signin');
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to="/" className="topbar-logo" aria-label="FushaGo home">
          <img src="/logo-icon.svg" alt="" width="32" height="32" />
          <span className="wordmark-small">Fusha<span className="go">Go</span></span>
        </Link>

        <nav className="topbar-nav">
          <NavLink to="/find">Find a pitch</NavLink>
          {user?.role === 'PLAYER' && <NavLink to="/my-bookings">My bookings</NavLink>}
          {user?.role === 'OWNER' && <NavLink to="/owner/venues">My venues</NavLink>}
          {user && user.role !== 'PLAYER' && <NavLink to="/manage/bookings">Bookings</NavLink>}
          {user?.role === 'ADMIN' && <NavLink to="/admin/venues">Venues</NavLink>}
          {user?.role === 'ADMIN' && <NavLink to="/admin" end>Settings</NavLink>}
          {user ? (
            <>
              <span className="topbar-user">{user.name}</span>
              <button type="button" className="link-button" onClick={handleSignOut}>Sign out</button>
            </>
          ) : (
            <NavLink to="/signin">Sign in</NavLink>
          )}
        </nav>
      </header>

      {user && !user.emailVerified && <ConfirmEmailBanner email={user.email} />}

      <main className="container">
        {/* key: opening another page clears an old error */}
        <ErrorBoundary key={pathname}><Outlet /></ErrorBoundary>
      </main>
    </div>
  );
}

// Rule 11: players must confirm their email before booking.
function ConfirmEmailBanner({ email }) {
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    try {
      const data = await api('/auth/resend-verification', { method: 'POST' });
      setMessage(data.message);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="banner">
      <span>📧 Confirm your email (<strong>{email}</strong>) to book. Open the link we sent you.</span>
      {message ? (
        <span>{message}</span>
      ) : (
        <button type="button" className="link-button" onClick={resend} disabled={sending}>
          {sending ? 'Sending…' : 'Send the link again'}
        </button>
      )}
    </div>
  );
}
