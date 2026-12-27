// Admin → Settings (/admin). Only for ADMIN accounts (see App.jsx).
// The admin pastes the Claude API key here. It is saved on the server;
// this page only ever shows the start and end of it (e.g. sk-ant-…a1b2).
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDateTime } from '../format.js';
import { FormSkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage, SuccessMessage } from '../components/Status.jsx';

export default function AdminSettings() {
  const [claudeKey, setClaudeKey] = useState(null); // { isSet, preview, updatedAt }
  const [newKey, setNewKey] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  // Load the current settings once.
  useEffect(() => {
    api('/admin/settings')
      .then((data) => setClaudeKey(data.claudeKey))
      .catch((err) => setError(err.message));
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccess('');
    if (!newKey.trim()) {
      setError('Paste your Claude API key first.');
      return;
    }
    setSaving(true);
    try {
      const data = await api('/admin/settings/claude-key', { method: 'PUT', body: { apiKey: newKey } });
      setClaudeKey(data.claudeKey);
      setNewKey(''); // clear the box so the key isn't left on screen
      setSuccess('Key saved.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!claudeKey && !error) return <FormSkeleton fields={1} />;

  return (
    <>
      <h1>Settings</h1>

      <div className="card form-card">
        <h2>Claude API</h2>
        <p className="muted">
          The Claude API key for “Describe your game” on Find a pitch. It is kept only on the server and is never shown in full again.
          Without a key, players simply use the normal search.
        </p>

        {claudeKey && (
          <p className="key-status">
            {claudeKey.isSet ? (
              <>
                <span className="free-badge">Saved</span> <code>{claudeKey.preview}</code>{' '}
                <span className="muted">· updated {formatDateTime(claudeKey.updatedAt)}</span>
              </>
            ) : (
              <span className="full-badge">No key yet</span>
            )}
          </p>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <label>
            {claudeKey?.isSet ? 'Replace the key' : 'API key'}
            <input
              type="password"
              autoComplete="off"
              placeholder="sk-ant-..."
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
            />
          </label>

          <ErrorMessage>{error}</ErrorMessage>
          <SuccessMessage>{success}</SuccessMessage>

          <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
            {saving ? 'Saving…' : 'Save key'}
          </button>
        </form>
      </div>
    </>
  );
}
