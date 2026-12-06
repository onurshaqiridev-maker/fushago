// Opened from the confirm-email link: /verify-email?token=...
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ErrorMessage, Loading, SuccessMessage } from '../components/Status.jsx';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const { refreshUser } = useAuth();
  const [state, setState] = useState({ status: 'loading', message: '' });
  const sent = useRef(false); // React may run effects twice in development; send only once

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    api('/auth/verify-email', { method: 'POST', body: { token: params.get('token') || '' } })
      .then(async (data) => {
        await refreshUser(); // hides the "confirm your email" banner
        setState({ status: 'done', message: data.message });
      })
      .catch((err) => setState({ status: 'error', message: err.message }));
  }, [params, refreshUser]);

  return (
    <div className="card form-card">
      <h1>Confirm email</h1>
      {state.status === 'loading' && <Loading text="Confirming…" />}
      {state.status === 'done' && (
        <>
          <SuccessMessage>{state.message}</SuccessMessage>
          <Link className="btn btn-primary btn-block" to="/find">Find a pitch</Link>
        </>
      )}
      {state.status === 'error' && (
        <>
          <ErrorMessage>{state.message}</ErrorMessage>
          <p className="muted">Sign in and use “Send the link again” at the top of the page.</p>
        </>
      )}
    </div>
  );
}
