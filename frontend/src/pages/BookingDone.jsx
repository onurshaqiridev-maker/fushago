// Flow 1, steps 7–8: the booking is saved; share it in WhatsApp.
// Flow 2: "We're coming" (from 3 hours before) and "Cancel booking".
// The reminder email links here with ?answer=coming or ?answer=cancel.
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { euro, formatDate, formatDateTime, formatTime } from '../format.js';
import { SummarySkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage, SuccessMessage } from '../components/Status.jsx';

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
  const [params] = useSearchParams();
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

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
  if (!booking) return <SummarySkeleton />;

  const now = Date.now();
  const notStarted = new Date(booking.startsAt) > now;
  const canCancel = ['PENDING', 'CONFIRMED'].includes(booking.status) && notStarted;
  // "We're coming" appears from 3 hours before the start (when the reminder is sent).
  const canSayComing = booking.status === 'CONFIRMED' && notStarted && now >= new Date(booking.reminderAt);

  async function sayComing() {
    try {
      const data = await api(`/bookings/${booking.id}/coming`, { method: 'POST', body: {} });
      setBooking(data.booking);
    } catch (err) {
      setError(err.message);
    }
  }

  function onCancelled(data) {
    setBooking(data.booking);
    setMessage(data.strike ? 'Booking cancelled. Because it was less than 6 hours before the start, you got ½ strike.' : 'Booking cancelled. No strike.');
  }

  return (
    <div className="card form-card">
      <SuccessMessage>{message}</SuccessMessage>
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
      {booking.status === 'CANCELLED' && booking.cancelledBy === 'player' && <h1>Booking cancelled</h1>}
      {booking.status === 'CANCELLED' && booking.cancelledBy === 'venue' && (
        <>
          <h1>Not booked</h1>
          <ErrorMessage>
            The venue cancelled this booking{booking.cancelReason && `: ${booking.cancelReason.replace(/\.$/, '')}`}. This is not a strike for you.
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
        {booking.status === 'CONFIRMED' && notStarted && (
          <><dt>Free cancel</dt><dd>until {formatDateTime(booking.cancellationDeadline)}</dd></>
        )}
      </dl>

      {canSayComing && (booking.comingAt ? (
        <SuccessMessage>You told the venue you're coming. Have a great game! ⚽</SuccessMessage>
      ) : (
        <button type="button" className="btn btn-primary btn-block" onClick={sayComing}>✅ We're coming</button>
      ))}

      {/* Only share games that are going to happen */}
      {['PENDING', 'CONFIRMED'].includes(booking.status) && (
        <a className="btn btn-whatsapp btn-block" href={whatsAppLink(booking)} target="_blank" rel="noopener noreferrer">
          Share in WhatsApp · {euro(booking.perPersonCents)} each
        </a>
      )}
      {canCancel && (
        <CancelBooking booking={booking} startOpen={params.get('answer') === 'cancel'} onCancelled={onCancelled} />
      )}
      {booking.status === 'CANCELLED' && <Link className="btn btn-primary btn-block" to="/find">Find another time</Link>}
      <Link className="btn btn-secondary btn-block" to="/my-bookings">My bookings</Link>
    </div>
  );
}

// "Cancel booking" opens a box that says clearly if it is free or costs ½ strike (rule 5).
function CancelBooking({ booking, startOpen, onCancelled }) {
  const [open, setOpen] = useState(startOpen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) {
    return (
      <button type="button" className="btn btn-secondary btn-block" onClick={() => setOpen(true)}>
        Cancel booking
      </button>
    );
  }

  const late = booking.status === 'CONFIRMED' && Date.now() > new Date(booking.cancellationDeadline);

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      onCancelled(await api(`/bookings/${booking.id}/cancel`, { method: 'POST', body: {} }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className={`alert ${late ? 'alert-error' : 'alert-info'} cancel-box`}>
      <div>
        <strong>Cancel this booking?</strong>
        <p>
          {booking.status === 'PENDING' && 'Withdrawing a request is free (no strike).'}
          {booking.status === 'CONFIRMED' && !late && 'It is more than 6 hours before the start, so cancelling is free (no strike).'}
          {late && 'It is less than 6 hours before the start: you will get ½ strike. With 2 strikes in 60 days, the venue must approve your next bookings.'}
        </p>
        <ErrorMessage>{error}</ErrorMessage>
        <div className="request-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={cancel}>
            {busy ? 'Cancelling…' : 'Yes, cancel'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setOpen(false)}>
            Keep booking
          </button>
        </div>
      </div>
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
  // key: when the status changes, React makes a new badge, so its little "pop" plays again
  return <span key={status} className={`status status-${status.toLowerCase()}`}>{STATUS_TEXT[status] || status}</span>;
}
