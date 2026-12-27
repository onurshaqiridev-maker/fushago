// Flow 1, step 3: a venue's pitches and their 1-hour slots for one day.
// Free slots are green buttons; taken, blocked and too-late slots are grey.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { bookableDates, euro, formatDay, formatTime, todayLocal } from '../format.js';
import { SlotsSkeleton, VenueSkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage } from '../components/Status.jsx';
import VenuePhoto from '../components/VenuePhoto.jsx';

const STATE_LABEL = { taken: 'Taken', blocked: 'Closed', unavailable: '—' };

export default function VenuePage() {
  const { venueId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth(); // slots depend on who is signed in (rule 7)
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const dates = bookableDates();
  const date = dates.includes(params.get('date')) ? params.get('date') : todayLocal();
  const dayIndex = dates.indexOf(date);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); // keep the venue's name and photo while a new day loads
    setError('');
    api(`/venues/${venueId}/slots?date=${date}`)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [venueId, date, user?.id]);

  // Flow 1, step 4: tap a free slot → booking summary (sign-in is asked there if needed).
  function pick(pitch, slot) {
    navigate(`/book?venue=${venueId}&pitch=${pitch.id}&start=${encodeURIComponent(slot.startsAt)}`);
  }

  if (!data && !error) return <VenueSkeleton />;
  const photos = data?.venue.photos || [];

  return (
    <>
      <Link to={data ? `/find?city=${encodeURIComponent(data.venue.city)}&date=${date}` : '/find'} className="back">
        ← All venues
      </Link>

      <ErrorMessage>{error}</ErrorMessage>

      {data && (
        <>
          {photos.length > 0 && <VenuePhoto className="venue-cover" url={photos[0].url} alt={`Photo of ${data.venue.name}`} eager />}
          <h1>{data.venue.name}</h1>
          <p className="muted">{data.venue.address} · <a href={`tel:${data.venue.phone}`}>{data.venue.phone}</a></p>
          {data.venue.description && <p className="venue-description">{data.venue.description}</p>}

          {data.needsApproval && (
            <p className="alert alert-info">
              ℹ️ Because of recent no-shows or late cancellations, the venue must approve your bookings,
              so you can book only until <strong>2 hours before</strong> the start. Slots starting sooner are grey.
            </p>
          )}

          <div className="day-picker">
            <button type="button" className="btn btn-secondary" disabled={dayIndex <= 0}
              onClick={() => setParams({ date: dates[dayIndex - 1] })} aria-label="Previous day">←</button>
            <strong>{dayIndex === 0 ? 'Today' : formatDay(date)}</strong>
            <button type="button" className="btn btn-secondary" disabled={dayIndex >= dates.length - 1}
              onClick={() => setParams({ date: dates[dayIndex + 1] })} aria-label="Next day">→</button>
          </div>

          {loading && data.pitches.map((pitch) => <SlotsSkeleton key={pitch.id} />)}
          {!loading && !error && data.pitches.map((pitch) => (
            <section key={pitch.id} className="card">
              <h2>{pitch.name}</h2>
              <p className="muted">
                {pitch.surface === 'INDOOR' ? 'Indoor' : 'Outdoor'} · {pitch.playersPerSide}-a-side
              </p>
              {pitch.slots.length === 0 ? (
                <p className="empty">Closed on this day.</p>
              ) : (
                <div className="slots">
                  {pitch.slots.map((slot) =>
                    slot.state === 'free' ? (
                      <button key={slot.startsAt} type="button" className="slot slot-free" onClick={() => pick(pitch, slot)}>
                        <strong>{formatTime(slot.startsAt)}</strong>
                        <span>{euro(slot.priceCents)}</span>
                      </button>
                    ) : (
                      <span key={slot.startsAt} className="slot slot-off">
                        <strong>{formatTime(slot.startsAt)}</strong>
                        <span>{STATE_LABEL[slot.state]}</span>
                      </span>
                    ),
                  )}
                </div>
              )}
            </section>
          ))}

          {photos.length > 1 && (
            <>
              <h2>More photos</h2>
              <div className="photo-grid">
                {photos.slice(1).map((p) => <VenuePhoto key={p.id} className="venue-photo" url={p.url} alt={`Photo of ${data.venue.name}`} />)}
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
