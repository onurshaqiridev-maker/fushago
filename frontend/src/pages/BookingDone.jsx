// Flow 1, steps 7–8: the booking is saved; share it in WhatsApp.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.js';
import { euro, formatDate, formatDateTime, formatTime } from '../format.js';
import { ErrorMessage, Loading, SuccessMessage } from '../components/Status.jsx';

// Rule 12: the WhatsApp message shows the per-person price (information only).
function whatsAppLink(booking) {
  const text =
    `⚽ Football ${formatDate(booking.startsAt)} at ${formatTime(booking.startsAt)}\n` +
    `📍 ${booking.venue.name}, ${booking.pitch.name} – ${booking.venue.address}\n` +
    `💶 ${euro(booking.perPersonCents)} each (${euro(booking.priceCents)} total, pay at the venue)\n` +
    'Booked with FushaGo';
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export default function BookingDone() {
  const { bookingId } = useParams();
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api(`/bookings/${bookingId}`)
      .then((data) => setBooking(data.booking))
      .catch((err) => setError(err.message));
  }, [bookingId]);

  if (error) {
    return (
      <div className="card">
        <ErrorMessage>{error}</ErrorMessage>
        <Link className="btn btn-secondary" to="/my-bookings">My bookings</Link>
      </div>
    );
  }
  if (!booking) return <Loading />;

  return (
    <div className="card form-card">
      {booking.status === 'PENDING' && (
        <>
          <h1>Request sent</h1>
          <p>
            Because of earlier no-shows or late cancellations, the venue must approve this booking.
            We'll email you when they answer. The slot is held for you meanwhile.
            If the venue hasn't answered by <strong>{formatDateTime(booking.answerBy)}</strong> (1 hour before the start),
            the request is cancelled automatically, with no strike.
          </p>
        </>
      )}
      {booking.status === 'CONFIRMED' && (
        <>
          <h1>You're booked! ⚽</h1>
          <SuccessMessage>We sent a confirmation email. The venue can see your booking.</SuccessMessage>
        </>
      )}
      {booking.status === 'CANCELLED' && (
        <>
          <h1>Not booked</h1>
          <ErrorMessage>
            This booking was cancelled{booking.cancelReason ? `: ${booking.cancelReason}` : ' by the venue.'}
          </ErrorMessage>
        </>
      )}
      {['PLAYED', 'NO_SHOW'].includes(booking.status) && <h1>Your booking</h1>}

      <dl className="summary">
        <dt>Venue</dt><dd>{booking.venue.name}<br /><span className="muted">{booking.venue.address}</span></dd>
        <dt>Pitch</dt><dd>{booking.pitch.name}</dd>
        <dt>When</dt><dd>{formatDate(booking.startsAt)}, {formatTime(booking.startsAt)} – {formatTime(booking.endsAt)}</dd>
        <dt>Price</dt><dd className="price">{euro(booking.priceCents)} <span className="muted">· pay at the venue</span></dd>
        <dt>Status</dt><dd><StatusBadge status={booking.status} /></dd>
      </dl>

      {/* Only share games that are going to happen */}
      {['PENDING', 'CONFIRMED'].includes(booking.status) && (
        <a className="btn btn-whatsapp btn-block" href={whatsAppLink(booking)} target="_blank" rel="noopener noreferrer">
          Share in WhatsApp · {euro(booking.perPersonCents)} each
        </a>
      )}
      {booking.status === 'CANCELLED' && <Link className="btn btn-primary btn-block" to="/find">Find another time</Link>}
      <Link className="btn btn-secondary btn-block" to="/my-bookings">My bookings</Link>
    </div>
  );
}

const STATUS_TEXT = {
  PENDING: 'Waiting for approval',
  CONFIRMED: 'Confirmed',
  CANCELLED: 'Cancelled',
  PLAYED: 'Played',
  NO_SHOW: 'No-show',
};

export function StatusBadge({ status }) {
  return <span className={`status status-${status.toLowerCase()}`}>{STATUS_TEXT[status] || status}</span>;
}
