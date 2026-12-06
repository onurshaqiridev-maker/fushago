// Flow 1, step 7: owners and staff see the bookings at their venue(s).
// Admins see all venues. The back end decides which venues each person may see.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api.js';
import { euro, formatDay, formatTime, todayLocal } from '../format.js';
import { ErrorMessage, Loading } from '../components/Status.jsx';
import { StatusBadge } from './BookingDone.jsx';

export default function ManageBookings() {
  const [params, setParams] = useSearchParams();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : todayLocal();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError('');
    api(`/manage/bookings?date=${date}`)
      .then((result) => !cancelled && setData(result))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [date]);

  return (
    <>
      <h1>Venue bookings</h1>

      <div className="card filters">
        <label>
          Day
          <input type="date" value={date} onChange={(e) => e.target.value && setParams({ date: e.target.value })} />
        </label>
        <p className="muted">{date === todayLocal() ? 'Today' : formatDay(date)}</p>
      </div>

      <ErrorMessage>{error}</ErrorMessage>
      {!data && !error && <Loading />}
      {data?.venues.length === 0 && <p className="empty">You don't have any venues yet.</p>}

      {data?.venues.map((venue) => (
        <section key={venue.id} className="card">
          <h2>{venue.name}</h2>
          <p className="muted">{venue.city}{venue.status !== 'APPROVED' && ` · ${venue.status.toLowerCase()}`}</p>

          {venue.bookings.length === 0 ? (
            <p className="empty">No bookings on this day.</p>
          ) : (
            <ul className="timeline">
              {venue.bookings.map((b) => (
                <li key={b.id}>
                  <strong className="timeline-time">{formatTime(b.startsAt)}</strong>
                  <div>
                    <div>{b.player.name} · {b.pitch.name}</div>
                    <div className="muted">
                      {b.player.phone && <a href={`tel:${b.player.phone}`}>{b.player.phone}</a>} · {euro(b.priceCents)}
                    </div>
                  </div>
                  <StatusBadge status={b.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
