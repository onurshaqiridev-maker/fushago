// Admin → Settings (fushago.app/admin/settings).
// Here the admin pastes the Claude API key. It is saved on the server;
// the page only ever shows the start and end of it (e.g. sk-ant-…a1b2).
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLanguage } from '../i18n.jsx';
import { getJson, sendJson } from '../api.js';
import { formatDateTime } from '../format.js';

function AdminSettingsPage() {
  const { t, lang } = useLanguage();
  const navigate = useNavigate();
  const [claudeKey, setClaudeKey] = useState(null); // { isSet, preview, updatedAt }
  const [newKey, setNewKey] = useState('');
  const [message, setMessage] = useState(null); // { type: 'ok' | 'error', text }
  const [isSaving, setIsSaving] = useState(false);

  // Load the settings. Not logged in → back to the login form.
  useEffect(() => {
    getJson('/api/admin/settings')
      .then((data) => setClaudeKey(data.claudeKey))
      .catch((error) => {
        if (error.status === 401) navigate('/admin', { replace: true });
        else setMessage({ type: 'error', text: t('error') });
      });
  }, [navigate, t]);

  async function saveKey(event) {
    event.preventDefault();
    setMessage(null);
    setIsSaving(true);
    try {
      const data = await sendJson('PUT', '/api/admin/settings/claude-key', { apiKey: newKey });
      setClaudeKey(data.claudeKey);
      setNewKey(''); // clear the box so the key isn't left on screen
      setMessage({ type: 'ok', text: t('keySaved') });
    } catch (error) {
      if (error.status === 401) return navigate('/admin', { replace: true });
      setMessage({ type: 'error', text: error.code === 'BAD_KEY' ? t('badKey') : t('error') });
    } finally {
      setIsSaving(false);
    }
  }

  async function logOut() {
    await sendJson('POST', '/api/admin/logout');
    navigate('/admin');
  }

  return (
    <main className="admin-page">
      <div className="admin-top">
        <h1>{t('settings')}</h1>
        <button type="button" className="button-secondary" onClick={logOut}>{t('logOut')}</button>
      </div>

      {!claudeKey && !message && <p className="message">{t('loading')}</p>}

      {claudeKey && (
        <form className="card form" onSubmit={saveKey}>
          <h2>Claude API</h2>
          <p className="muted">{t('claudeHelp')}</p>

          <p className="key-status">
            {claudeKey.isSet ? (
              <>
                <span className="pill pill-lime">{t('keyIsSet')}</span>{' '}
                <code>{claudeKey.preview}</code>{' '}
                <span className="muted">
                  · {t('updated')} {formatDateTime(claudeKey.updatedAt, lang)}
                </span>
              </>
            ) : (
              <span className="pill pill-grey">{t('keyNotSet')}</span>
            )}
          </p>

          <label className="field">
            <span>{claudeKey.isSet ? t('replaceKey') : t('apiKey')}</span>
            <input
              type="password"
              autoComplete="off"
              placeholder="sk-ant-..."
              required
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
            />
          </label>

          <button type="submit" className="button-primary" disabled={isSaving}>
            {isSaving ? t('loading') : t('saveKey')}
          </button>
        </form>
      )}

      {message && (
        <p className={message.type === 'ok' ? 'form-ok' : 'form-error'} role="status">{message.text}</p>
      )}
    </main>
  );
}

export default AdminSettingsPage;
