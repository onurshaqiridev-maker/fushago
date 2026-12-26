// Flow 1, steps 5–6: booking summary and "Confirm booking".
// Address: /book?venue=1&pitch=2&start=2026-12-10T19:00:00.000Z
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { euro, formatDate, formatDateTime, formatTime, localDateOf } from '../format.js';
import { SummarySkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage } from '../components/Status.jsx';

export default function BookSummary() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const venueId = params.get('venue');
  const pitchId = Number(params.get('pitch'));
  const start = params.get('start');

  const [summary, setSummary] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Load the slot again from the server, so price and availability are up to date.
  useEffect(() => {
    if (!venueId || !pitchId || !start || Number.isNaN(new Date(start).getTime())) {
      setLoadError('This booking link is not complete. Pick a slot again.');
      return;
    }
    api(`/venues/${venueId}/slots?date=${localDateOf(start)}`)
      .then((data) => {
        const pitch = data.pitches.find((p) => p.id === pitchId);
        const slot = pitch?.slots.find((s) => s.startsAt === new Date(start).toISOString());
        if (!slot) throw new Error('This slot does not exist. Pick another time.');
        setSummary({ venue: data.venue, pitch, slot });
      })
      .catch((err) => setLoadError(err.message));
  }, [venueId, pitchId, start]);

  async function confirm() {
    setError('');
    setSubmitting(true);
    try {
      const data = await api('/bookings', { method: 'POST', body: { pitchId, startsAt: summary.slot.startsAt } });
      navigate(`/bookings/${data.booking.id}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  const backToVenue = `/venues/${venueId}?date=${start ? localDateOf(start) : ''}`;

  if (loadError) {
    return (
      <div className="card">
        <ErrorMessage>{loadError}</ErrorMessage>
        <Link className="btn btn-secondary" to="/find">Find another pitch</Link>
      </div>
    );
  }
  if (!summary) return <SummarySkeleton />;

  const { venue, pitch, slot } = summary;
  const deadline = new Date(new Date(slot.startsAt).getTime() - 6 * 60 * 60 * 1000); // rule 5

  return (
    <div className="card form-card">
      <h1>Your booking</h1>

      <dl className="summary">
        <dt>Venue</dt><dd>{venue.name}<br /><span className="muted">{venue.address}</span></dd>
        <dt>Pitch</dt><dd>{pitch.name}</dd>
        <dt>Date</dt><dd>{formatDate(slot.startsAt)}</dd>
        <dt>Time</dt><dd>{formatTime(slot.startsAt)} – {formatTime(slot.endsAt)}</dd>
        <dt>Price</dt><dd className="price">{euro(slot.priceCents)}</dd>
      </dl>

      <ul className="notes">
        <li>💶 <strong>Pay at the venue</strong> (cash or card). No fees.</li>
        <li>🕕 Free cancellation until <strong>{formatDateTime(deadline)}</strong>.</li>
      </ul>

      {slot.state !== 'free' && <ErrorMessage>This slot is not free any more. Pick another time.</ErrorMessage>}
      {!user.emailVerified && (
        <ErrorMessage>Confirm your email first. We sent a link to {user.email}.</ErrorMessage>
      )}
      <ErrorMessage>{error}</ErrorMessage>

      {error || slot.state !== 'free' ? (
        <Link className="btn btn-secondary btn-block" to={backToVenue}>Pick another time</Link>
      ) : (
        <button type="button" className="btn btn-primary btn-block" onClick={confirm}
          disabled={submitting || !user.emailVerified}>
          {submitting ? 'Booking…' : 'Confirm booking'}
        </button>
      )}
    </div>
  );
}
