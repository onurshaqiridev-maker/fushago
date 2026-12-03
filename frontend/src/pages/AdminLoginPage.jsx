// Admin log in (fushago.app/admin). Only the admin account can log in here.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLanguage } from '../i18n.jsx';
import { getJson, sendJson } from '../api.js';

function AdminLoginPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorText, setErrorText] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Already logged in? Go straight to Settings.
  useEffect(() => {
    getJson('/api/admin/me')
      .then(() => navigate('/admin/settings', { replace: true }))
      .catch(() => {}); // not logged in: stay on the form
  }, [navigate]);

  async function handleSubmit(event) {
    event.preventDefault(); // stop the browser from reloading the page
    setErrorText('');
    setIsSending(true);
    try {
      await sendJson('POST', '/api/admin/login', { email, password });
      navigate('/admin/settings');
    } catch (error) {
      if (error.code === 'WRONG_LOGIN') setErrorText(t('wrongLogin'));
      else if (error.code === 'TOO_MANY_TRIES') setErrorText(t('tooManyTries'));
      else setErrorText(t('error'));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <main className="admin-page">
      <form className="card form" onSubmit={handleSubmit}>
        <h1>{t('adminLogin')}</h1>

        <label className="field">
          <span>{t('email')}</span>
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>

        <label className="field">
          <span>{t('password')}</span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>

        {errorText && <p className="form-error" role="alert">{errorText}</p>}

        <button type="submit" className="button-primary" disabled={isSending}>
          {isSending ? t('loading') : t('logIn')}
        </button>
      </form>
    </main>
  );
}

export default AdminLoginPage;
