// Flow 1, step 3: a venue's pitches and their 1-hour slots for one day.
// Free slots are green buttons; taken, blocked and too-late slots are grey.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { bookableDates, euro, formatDay, formatTime, todayLocal } from '../format.js';
import { ErrorMessage, Loading } from '../components/Status.jsx';

const STATE_LABEL = { taken: 'Taken', blocked: 'Closed', unavailable: '—' };

export default function VenuePage() {
  const { venueId } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth(); // slots depend on who is signed in (rule 7)
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const dates = bookableDates();
  const date = dates.includes(params.get('date')) ? params.get('date') : todayLocal();
  const dayIndex = dates.indexOf(date);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    api(`/venues/${venueId}/slots?date=${date}`)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [venueId, date, user?.id]);

  // Flow 1, step 4: tap a free slot → booking summary (sign-in is asked there if needed).
  function pick(pitch, slot) {
    navigate(`/book?venue=${venueId}&pitch=${pitch.id}&start=${encodeURIComponent(slot.startsAt)}`);
  }

  return (
    <>
      <Link to={data ? `/find?city=${encodeURIComponent(data.venue.city)}&date=${date}` : '/find'} className="back">
        ← All venues
      </Link>

      <ErrorMessage>{error}</ErrorMessage>
      {!data && !error && <Loading />}

      {data && (
        <>
          <h1>{data.venue.name}</h1>
          <p className="muted">{data.venue.address} · {data.venue.phone}</p>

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

          {data.pitches.map((pitch) => (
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
        </>
      )}
    </>
  );
}
