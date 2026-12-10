// Flow 1, step 4: sign up with name, email, phone number and password.
// /signup creates a player; /owner/signup (flow 3, step 1) creates a venue owner.
// The back end decides the role from the address, never from the form.
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { homeFor, safeNext } from '../components/RequireRole.jsx';
import { ErrorMessage } from '../components/Status.jsx';

// The same checks as the back end (backend/src/lib/validate.js), for quick feedback.
function validate({ name, email, phone, password }) {
  const errors = {};
  if (name.trim().length < 2) errors.name = 'Enter your name (at least 2 letters).';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = 'Enter a valid email.';
  const digits = phone.replace(/\D/g, '');
  if (!/^\+?[\d\s-]+$/.test(phone.trim()) || digits.length < 8 || digits.length > 15) {
    errors.phone = 'Enter a valid phone number, e.g. +383 44 123 456.';
  }
  if (password.length < 8) errors.password = 'At least 8 characters.';
  else if (new TextEncoder().encode(password).length > 72) errors.password = 'At most 72 characters.';
  return errors;
}

export default function SignUp({ owner = false }) {
  const { user, signUp } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user && !submitting) return <Navigate to={next || homeFor(user)} replace />;

  function update(field) {
    return (event) => setForm({ ...form, [field]: event.target.value });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    const errors = validate(form);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await signUp({ ...form, name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() }, { owner });
      navigate(owner ? '/owner/venues' : next || '/find', { replace: true });
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <div className="card form-card">
      <h1>{owner ? 'Add your venue to FushaGo' : 'Create your account'}</h1>
      <p className="muted">
        {owner
          ? 'Step 1: your owner account. Then you add your venue, pitches and prices. 3 months free after approval.'
          : "Free for players. We'll send you an email to confirm."}
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <Field label="Name" error={fieldErrors.name}>
          <input autoComplete="name" value={form.name} onChange={update('name')} />
        </Field>
        <Field label="Email" error={fieldErrors.email}>
          <input type="email" autoComplete="email" value={form.email} onChange={update('email')} />
        </Field>
        <Field label="Phone number" error={fieldErrors.phone}>
          <input type="tel" autoComplete="tel" placeholder="+383 44 123 456" value={form.phone} onChange={update('phone')} />
        </Field>
        <Field label="Password" error={fieldErrors.password} hint="At least 8 characters.">
          <input type="password" autoComplete="new-password" value={form.password} onChange={update('password')} />
        </Field>

        <ErrorMessage>{error}</ErrorMessage>

        <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="form-footer">
        Already have an account? <Link to={next ? `/signin?next=${encodeURIComponent(next)}` : '/signin'}>Sign in</Link>
      </p>
      <p className="form-footer">
        {owner ? <Link to="/signup">I want to book a pitch (player)</Link> : <Link to="/owner/signup">Own a pitch venue? Sign up as an owner</Link>}
      </p>
    </div>
  );
}

function Field({ label, error, hint, children }) {
  return (
    <label className={error ? 'has-error' : ''}>
      {label}
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}
