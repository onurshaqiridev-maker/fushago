// Flow 3, step 5: the admin approves new venues (they become visible to players and
// the 3-month free trial starts), or suspends a venue (hidden again).
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { formatDateTime } from '../format.js';
import { BookingsSkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage } from '../components/Status.jsx';
import VenuePhoto from '../components/VenuePhoto.jsx';

const TABS = [
  { status: 'PENDING', label: 'Waiting' },
  { status: 'APPROVED', label: 'Approved' },
  { status: 'SUSPENDED', label: 'Suspended' },
];

export default function AdminVenues() {
  const [status, setStatus] = useState('PENDING');
  const [venues, setVenues] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const data = await api(`/admin/venues?status=${status}`);
      setVenues(data.venues);
    } catch (err) {
      setError(err.message);
    }
  }, [status]);

  useEffect(() => {
    setVenues(null);
    load();
  }, [load]);

  return (
    <>
      <h1>Venues</h1>
      <div className="tabs">
        {TABS.map((tab) => (
          <button key={tab.status} type="button" className={`btn ${tab.status === status ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setStatus(tab.status)}>
            {tab.label}
          </button>
        ))}
      </div>

      <ErrorMessage>{error}</ErrorMessage>
      {!venues && !error && <BookingsSkeleton />}
      {venues?.length === 0 && <p className="empty">No venues here.</p>}

      {venues?.map((venue) => <VenueItem key={venue.id} venue={venue} onChanged={load} />)}
    </>
  );
}

function VenueItem({ venue, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = venue.pitchCount > 0 && venue.hasOpeningHours;

  async function act(action) {
    setBusy(true);
    setError('');
    try {
      await api(`/admin/venues/${venue.id}/${action}`, { method: 'POST', body: {} });
      await onChanged();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>{venue.name}</h2>
      <p className="muted">{venue.city} · {venue.address} · <a href={`tel:${venue.phone}`}>{venue.phone}</a></p>
      {venue.description && <p>{venue.description}</p>}
      {venue.photos.length > 0 && (
        <div className="photo-grid">
          {venue.photos.map((p) => <VenuePhoto key={p.id} className="venue-photo" url={p.url} alt={`Photo of ${venue.name}`} />)}
        </div>
      )}
      <p>
        Owner: <strong>{venue.owner.name}</strong> · <a href={`mailto:${venue.owner.email}`}>{venue.owner.email}</a> · {venue.owner.phone}
      </p>
      <p className="muted">
        {venue.pitchCount} pitch{venue.pitchCount === 1 ? '' : 'es'} · opening hours {venue.hasOpeningHours ? 'set' : 'missing'} ·
        added {formatDateTime(venue.createdAt)}
        {venue.trialEndsAt && ` · trial until ${formatDateTime(venue.trialEndsAt)}`}
      </p>

      {venue.status !== 'APPROVED' && !ready && (
        <p className="answer-by">Not ready: the owner must add at least one pitch and the opening hours.</p>
      )}
      <ErrorMessage>{error}</ErrorMessage>
      <div className="request-actions">
        {venue.status !== 'APPROVED' && (
          <button type="button" className="btn btn-primary" disabled={busy || !ready} onClick={() => act('approve')}>
            {busy ? 'Saving…' : venue.status === 'SUSPENDED' ? 'Approve again' : 'Approve'}
          </button>
        )}
        {venue.status === 'APPROVED' && (
          <button type="button" className="btn btn-secondary" disabled={busy}
            onClick={() => window.confirm(`Hide ${venue.name} from players?`) && act('suspend')}>
            Suspend
          </button>
        )}
      </div>
    </section>
  );
}
