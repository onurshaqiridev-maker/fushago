// The signed-in player's own bookings: upcoming first, then past.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { euro, formatDateTime } from '../format.js';
import { BookingsSkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage } from '../components/Status.jsx';
import { StatusBadge } from './BookingDone.jsx';

export default function MyBookings() {
  const [bookings, setBookings] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/bookings/mine')
      .then((data) => setBookings(data.bookings))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!bookings) return <BookingsSkeleton title="My bookings" />;

  const now = Date.now();
  const upcoming = bookings.filter((b) => new Date(b.endsAt) > now).reverse(); // soonest first
  const past = bookings.filter((b) => new Date(b.endsAt) <= now);

  return (
    <>
      <h1>My bookings</h1>

      {bookings.length === 0 && (
        <div className="card">
          <p className="empty">No bookings yet.</p>
          <Link className="btn btn-primary" to="/find">Find a pitch</Link>
        </div>
      )}

      {upcoming.length > 0 && <h2>Upcoming</h2>}
      <BookingList bookings={upcoming} />

      {past.length > 0 && <h2>Past</h2>}
      <BookingList bookings={past} />
    </>
  );
}

function BookingList({ bookings }) {
  return (
    <ul className="list">
      {bookings.map((b) => (
        <li key={b.id}>
          <Link className="card venue-card" to={`/bookings/${b.id}`}>
            <div>
              <h3>{formatDateTime(b.startsAt)}</h3>
              <p className="muted">{b.venue.name} · {b.pitch.name}</p>
              <p className="muted">{euro(b.priceCents)} · pay at the venue</p>
            </div>
            <StatusBadge status={b.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
