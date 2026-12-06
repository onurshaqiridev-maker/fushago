// Venue bookings for owners, staff and admins.
// - Flow 1, step 7: see the bookings of a day at your venue(s).
// - Rule 7: "Requests waiting" — bookings of players with 2 strikes. Only the
//   OWNER can approve or decline them; staff and admins only see them.
// The back end decides which venues each person may see, and checks every action again.
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { euro, formatDateTime, formatDay, formatTime, todayLocal } from '../format.js';
import { ErrorMessage, Loading } from '../components/Status.jsx';
import { StatusBadge } from './BookingDone.jsx';

export default function ManageBookings() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') || '') ? params.get('date') : todayLocal();
  const [data, setData] = useState(null);
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState('');

  // Loads the requests and the day's bookings. Called again after approve / decline.
  const load = useCallback(async () => {
    setError('');
    try {
      const [requestData, dayData] = await Promise.all([api('/manage/requests'), api(`/manage/bookings?date=${date}`)]);
      setRequests(requestData.requests);
      setData(dayData);
    } catch (err) {
      setError(err.message);
    }
  }, [date]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  return (
    <>
      <h1>Venue bookings</h1>

      <ErrorMessage>{error}</ErrorMessage>

      {requests?.length > 0 && (
        <section className="card requests">
          <h2>Requests waiting ({requests.length})</h2>
          <p className="muted">
            {user.role === 'OWNER'
              ? 'These players had no-shows or late cancellations, so you decide. Answer by 1 hour before the start, otherwise the request is declined automatically.'
              : 'Only the venue owner can approve or decline these.'}
          </p>
          <ul className="timeline">
            {requests.map((r) => (
              <RequestItem key={r.id} request={r} canAnswer={user.role === 'OWNER'} onAnswered={load} />
            ))}
          </ul>
        </section>
      )}

      <div className="card filters">
        <label>
          Day
          <input type="date" value={date} onChange={(e) => e.target.value && setParams({ date: e.target.value })} />
        </label>
        <p className="muted">{date === todayLocal() ? 'Today' : formatDay(date)}</p>
      </div>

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

// One waiting request with "Approve" and "Decline" (decline asks for an optional reason).
function RequestItem({ request, canAnswer, onAnswered }) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function answer(action) {
    setBusy(true);
    setError('');
    try {
      await api(`/manage/bookings/${request.id}/${action}`, {
        method: 'POST',
        body: action === 'decline' ? { reason: reason.trim() } : {},
      });
      await onAnswered(); // reload the lists; this request disappears
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <li className="request">
      <div>
        <strong>{formatDateTime(request.startsAt)}</strong>
        <div>{request.player.name} · {request.venue.name}, {request.pitch.name}</div>
        <div className="answer-by">⏰ Answer by {formatDateTime(request.answerBy)}</div>
        <div className="muted">
          {request.player.phone && <a href={`tel:${request.player.phone}`}>{request.player.phone}</a>} · {euro(request.priceCents)}
        </div>
      </div>

      {canAnswer && !declining && (
        <div className="request-actions">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => answer('approve')}>
            {busy ? 'Saving…' : 'Approve'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setDeclining(true)}>
            Decline
          </button>
        </div>
      )}

      {canAnswer && declining && (
        <div className="request-decline">
          <label>
            Reason for the player (optional)
            <input value={reason} maxLength={200} placeholder="e.g. Tournament that evening"
              onChange={(e) => setReason(e.target.value)} />
          </label>
          <div className="request-actions">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => answer('decline')}>
              {busy ? 'Saving…' : 'Decline request'}
            </button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setDeclining(false)}>
              Back
            </button>
          </div>
        </div>
      )}

      <ErrorMessage>{error}</ErrorMessage>
    </li>
  );
}
