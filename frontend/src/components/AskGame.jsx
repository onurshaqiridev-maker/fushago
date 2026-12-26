// AI feature "Describe your game" (docs/integrations.md).
// The player types a sentence, Claude understands it, and we show real free slots.
// This file is only downloaded when somebody opens the box (see FindPitch.jsx).
// If the AI is slow or down, the normal city + date search below keeps working.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { euro, formatDateTime, formatDay } from '../format.js';
import { SuggestionsSkeleton } from './Skeleton.jsx';

const EXAMPLES = ['Tomorrow evening in Prishtinë', 'Indoor this weekend, max €30', 'Nesër pas pune në Tetovë'];
const SLOW_AFTER_MS = 4000;

export default function AskGame() {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [answer, setAnswer] = useState(null); // { understood, suggestions }
  const [error, setError] = useState('');
  const box = useRef(null);

  useEffect(() => box.current?.focus(), []);

  // After 4 seconds, tell the player they don't have to wait.
  useEffect(() => {
    if (!busy) return undefined;
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [busy]);

  if (!user) {
    return (
      <p className="ask-panel">
        <Link to={`/signin?next=${encodeURIComponent('/find?ask=1')}`}>Sign in</Link> to describe your game in your own words.
      </p>
    );
  }

  async function ask(event) {
    event.preventDefault();
    setBusy(true);
    setSlow(false);
    setAnswer(null);
    setError('');
    try {
      setAnswer(await api('/ai/find-game', { method: 'POST', body: { text } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ask-panel">
      <form onSubmit={ask}>
        <label>
          When, where and how do you want to play?
          <textarea ref={box} rows={2} required minLength={3} maxLength={300} value={text}
            placeholder={EXAMPLES[0]} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="chips">
          {EXAMPLES.map((example) => (
            <button key={example} type="button" className="chip" onClick={() => setText(example)}>{example}</button>
          ))}
        </div>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? 'Looking…' : 'Find my game'}
        </button>
      </form>

      <div aria-live="polite">
        {busy && slow && <p className="muted">Still thinking. In a hurry? Pick a city and a date below.</p>}
        {busy && <SuggestionsSkeleton />}
        {error && <p className="alert alert-info">{error}</p>}
        {answer && <Answer answer={answer} />}
      </div>
    </div>
  );
}

// Shows what the AI understood, so the player notices if it got something wrong.
function Answer({ answer: { understood: u, suggestions } }) {
  const days = u.dateFrom === u.dateTo ? formatDay(u.dateFrom) : `${formatDay(u.dateFrom)} – ${formatDay(u.dateTo)}`;
  const hour = (h) => `${String(h).padStart(2, '0')}:00`;
  const parts = [
    u.city || 'All cities',
    days,
    u.fromHour === 0 && u.untilHour === 23 ? 'any time' : u.fromHour === u.untilHour ? `at ${hour(u.fromHour)}` : `start ${hour(u.fromHour)}–${hour(u.untilHour)}`,
    u.surface && (u.surface === 'INDOOR' ? 'indoor' : 'outdoor'),
    u.maxPriceCents && `up to ${euro(u.maxPriceCents)}`,
  ].filter(Boolean);

  return (
    <>
      <p className="muted understood">AI understood: <strong>{parts.join(' · ')}</strong></p>
      {suggestions.length === 0 ? (
        <p className="empty">Nothing free that fits. Try another time or day.</p>
      ) : (
        <ul className="list suggestions">
          {suggestions.map((s) => (
            <li key={`${s.pitch.id}-${s.startsAt}`}>
              <Link className="suggestion" to={`/book?venue=${s.venue.id}&pitch=${s.pitch.id}&start=${encodeURIComponent(s.startsAt)}`}>
                <span>
                  <strong>{formatDateTime(s.startsAt)}</strong>
                  <span className="muted">{s.venue.name} · {s.pitch.name}</span>
                </span>
                <span className="price">{euro(s.priceCents)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
