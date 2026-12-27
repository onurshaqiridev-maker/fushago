// Flow 3, steps 1–4: the owner sets up one venue.
// Sections: details, photos, opening hours, pitches and prices, weekly teams, closed times (rule 10).
// Every section saves on its own. The back end checks everything again.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.js';
import { euro, formatDateTime, todayLocal } from '../format.js';
import { shrinkPhoto } from '../shrink-photo.js';
import { FormSkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage, SuccessMessage } from '../components/Status.jsx';
import VenuePhoto from '../components/VenuePhoto.jsx';
import { VenueFields } from './OwnerVenues.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const HOURS = Array.from({ length: 25 }, (_, h) => h); // 0 … 24
const hourText = (h) => `${String(h).padStart(2, '0')}:00`;

// Money: the owner types euros ("25" or "25.50"), the back end wants cents (2550).
const toCents = (text) => Math.round(Number(String(text).replace(',', '.')) * 100);
const toEuroText = (cents) => (cents == null ? '' : String(cents / 100));

export default function OwnerVenue() {
  const { venueId } = useParams();
  const [venue, setVenue] = useState(null);
  const [error, setError] = useState('');

  // Loads the venue. Every section calls it again after saving.
  const load = useCallback(async () => {
    try {
      const data = await api(`/owner/venues/${venueId}`);
      setVenue(data.venue);
    } catch (err) {
      setError(err.message);
    }
  }, [venueId]);

  useEffect(() => {
    load();
  }, [load]);

  if (error && !venue) return <ErrorMessage>{error}</ErrorMessage>;
  if (!venue) return <FormSkeleton fields={5} wide />;

  return (
    <>
      <p><Link to="/owner/venues">← My venues</Link></p>
      <h1>{venue.name}</h1>
      {venue.status === 'PENDING' && (
        <div className="alert alert-info">
          Players can't see this venue yet. Add your <strong>opening hours</strong> and at least one <strong>pitch</strong>,
          then the FushaGo team approves it and your 3-month free trial starts.
        </div>
      )}
      {venue.status === 'APPROVED' && <SuccessMessage>Visible to players. </SuccessMessage>}
      {venue.status === 'SUSPENDED' && <ErrorMessage>Suspended by FushaGo: players can't see it. Contact us.</ErrorMessage>}

      <DetailsSection venue={venue} onSaved={load} />
      <PhotosSection venue={venue} onSaved={load} />
      <HoursSection venue={venue} onSaved={load} />
      <PitchesSection venue={venue} onSaved={load} />
      {venue.pitches.length > 0 && <WeeklySection venue={venue} onSaved={load} />}
      {venue.pitches.length > 0 && <BlocksSection venue={venue} onSaved={load} />}
    </>
  );
}

// Runs a save, shows "Saved" or the error, then reloads the venue.
function useSaver(onSaved) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function run(action, successText = 'Saved.') {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await action();
      await onSaved();
      setMessage(typeof successText === 'function' ? successText(result) : successText);
      return result;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, message, run };
}

// ---------- 1. Details ----------
function DetailsSection({ venue, onSaved }) {
  const [form, setForm] = useState({
    name: venue.name, city: venue.city, address: venue.address, phone: venue.phone, description: venue.description || '',
  });
  const { busy, error, message, run } = useSaver(onSaved);
  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); run(() => api(`/owner/venues/${venue.id}`, { method: 'PUT', body: form })); }}>
      <h2>1. Venue details</h2>
      <VenueFields form={form} update={update} />
      <ErrorMessage>{error}</ErrorMessage>
      <SuccessMessage>{message}</SuccessMessage>
      <button type="submit" className="btn btn-secondary" disabled={busy}>{busy ? 'Saving…' : 'Save details'}</button>
    </form>
  );
}

// ---------- 2. Photos ----------
const MAX_PHOTOS = 4;

function PhotosSection({ venue, onSaved }) {
  const { busy, error, message, run } = useSaver(onSaved);

  async function add(event) {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;
    await run(async () => {
      const image = await shrinkPhoto(file);
      return api(`/owner/venues/${venue.id}/photos`, { method: 'POST', body: { image } });
    }, 'Photo added.');
    input.value = ''; // so the same photo can be chosen again
  }

  return (
    <section className="card">
      <h2>2. Photos</h2>
      <p className="muted">Up to {MAX_PHOTOS}. The first photo is the one players see in the list.</p>
      {venue.photos.length > 0 && (
        <ul className="photo-grid">
          {venue.photos.map((photo, i) => (
            <li key={photo.id}>
              <VenuePhoto className="venue-photo" url={photo.url} alt={`Photo ${i + 1} of ${venue.name}`} />
              <button type="button" className="btn btn-secondary" disabled={busy} aria-label={`Delete photo ${i + 1}`}
                onClick={() => run(() => api(`/owner/photos/${photo.id}`, { method: 'DELETE' }), 'Photo deleted.')}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <ErrorMessage>{error}</ErrorMessage>
      <SuccessMessage>{message}</SuccessMessage>
      {venue.photos.length < MAX_PHOTOS && (
        <label className={`btn btn-secondary file-button ${busy ? 'is-busy' : ''}`}>
          {busy ? 'Saving…' : 'Add a photo'}
          <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={add} />
        </label>
      )}
    </section>
  );
}

// ---------- 3. Opening hours ----------
function HoursSection({ venue, onSaved }) {
  // One row per day: open or closed, from, until.
  const [days, setDays] = useState(() =>
    Object.fromEntries(WEEK_ORDER.map((d) => {
      const saved = venue.openingHours.find((h) => h.dayOfWeek === d);
      return [d, saved ? { open: true, openHour: saved.openHour, closeHour: saved.closeHour } : { open: false, openHour: 16, closeHour: 24 }];
    })),
  );
  const { busy, error, message, run } = useSaver(onSaved);
  const change = (d, field, value) => setDays({ ...days, [d]: { ...days[d], [field]: value } });

  function save(event) {
    event.preventDefault();
    const list = WEEK_ORDER.filter((d) => days[d].open).map((d) => ({ dayOfWeek: d, openHour: days[d].openHour, closeHour: days[d].closeHour }));
    run(() => api(`/owner/venues/${venue.id}/hours`, { method: 'PUT', body: { days: list } }));
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>3. Opening hours</h2>
      <p className="muted">Games are 1 hour. The last game starts 1 hour before closing.</p>
      <div className="hours-table">
        {WEEK_ORDER.map((d) => (
          <div key={d} className="hours-row">
            <label className="check">
              <input type="checkbox" checked={days[d].open} onChange={(e) => change(d, 'open', e.target.checked)} />
              {DAYS[d]}
            </label>
            {days[d].open ? (
              <span className="hours-pick">
                <select aria-label={`${DAYS[d]} opens`} value={days[d].openHour} onChange={(e) => change(d, 'openHour', Number(e.target.value))}>
                  {HOURS.slice(0, 24).map((h) => <option key={h} value={h}>{hourText(h)}</option>)}
                </select>
                –
                <select aria-label={`${DAYS[d]} closes`} value={days[d].closeHour} onChange={(e) => change(d, 'closeHour', Number(e.target.value))}>
                  {HOURS.slice(1).map((h) => <option key={h} value={h}>{h === 24 ? 'midnight' : hourText(h)}</option>)}
                </select>
              </span>
            ) : (
              <span className="muted">Closed</span>
            )}
          </div>
        ))}
      </div>
      <ErrorMessage>{error}</ErrorMessage>
      <SuccessMessage>{message}</SuccessMessage>
      <button type="submit" className="btn btn-secondary" disabled={busy}>{busy ? 'Saving…' : 'Save opening hours'}</button>
    </form>
  );
}

// ---------- 4. Pitches and prices ----------
function PitchesSection({ venue, onSaved }) {
  return (
    <section className="card">
      <h2>4. Pitches and prices</h2>
      <p className="muted">A new price only counts for new bookings. Existing bookings keep their price.</p>
      {venue.pitches.map((pitch) => <PitchForm key={pitch.id} pitch={pitch} onSaved={onSaved} />)}
      <PitchForm venueId={venue.id} onSaved={onSaved} />
    </section>
  );
}

// Edits an existing pitch, or (without `pitch`) adds a new one.
function PitchForm({ pitch, venueId, onSaved }) {
  const empty = { name: '', surface: 'OUTDOOR', playersPerSide: 5, price: '', peakPrice: '', peakFromHour: 19, isActive: true };
  const [form, setForm] = useState(pitch
    ? { ...pitch, price: toEuroText(pitch.priceCents), peakPrice: toEuroText(pitch.peakPriceCents), peakFromHour: pitch.peakFromHour ?? 19 }
    : empty);
  const { busy, error, message, run } = useSaver(onSaved);
  const update = (field) => (event) => setForm({ ...form, [field]: event.target.type === 'checkbox' ? event.target.checked : event.target.value });

  async function save(event) {
    event.preventDefault();
    const body = {
      name: form.name,
      surface: form.surface,
      playersPerSide: Number(form.playersPerSide),
      priceCents: toCents(form.price),
      peakPriceCents: form.peakPrice === '' ? null : toCents(form.peakPrice),
      peakFromHour: form.peakPrice === '' ? null : Number(form.peakFromHour),
      isActive: form.isActive,
    };
    const saved = await run(() => (pitch
      ? api(`/owner/pitches/${pitch.id}`, { method: 'PUT', body })
      : api(`/owner/venues/${venueId}/pitches`, { method: 'POST', body })), pitch ? 'Saved.' : 'Pitch added.');
    if (saved && !pitch) setForm(empty);
  }

  return (
    <form className="sub-card" onSubmit={save}>
      <h3>{pitch ? pitch.name : 'Add a pitch'}</h3>
      <div className="form-grid">
        <label>Name<input required value={form.name} onChange={update('name')} placeholder="e.g. Pitch 1" /></label>
        <label>
          Indoor or outdoor
          <select value={form.surface} onChange={update('surface')}>
            <option value="OUTDOOR">Outdoor</option>
            <option value="INDOOR">Indoor</option>
          </select>
        </label>
        <label>
          Players per side
          <select value={form.playersPerSide} onChange={update('playersPerSide')}>
            {[5, 6, 7, 8, 11].map((n) => <option key={n} value={n}>{n}-a-side</option>)}
          </select>
        </label>
        <label>Price per hour (€)<input required inputMode="decimal" value={form.price} onChange={update('price')} placeholder="25" /></label>
        <label>Evening price (€, optional)<input inputMode="decimal" value={form.peakPrice} onChange={update('peakPrice')} placeholder="30" /></label>
        {form.peakPrice !== '' && (
          <label>
            Evening price from
            <select value={form.peakFromHour} onChange={update('peakFromHour')}>
              {HOURS.slice(1, 24).map((h) => <option key={h} value={h}>{hourText(h)}</option>)}
            </select>
          </label>
        )}
        {pitch && (
          <label className="check form-wide">
            <input type="checkbox" checked={form.isActive} onChange={update('isActive')} />
            Players can book this pitch
          </label>
        )}
      </div>
      <ErrorMessage>{error}</ErrorMessage>
      <SuccessMessage>{message}</SuccessMessage>
      <button type="submit" className={`btn ${pitch ? 'btn-secondary' : 'btn-primary'}`} disabled={busy}>
        {busy ? 'Saving…' : pitch ? 'Save pitch' : 'Add pitch'}
      </button>
    </form>
  );
}

// ---------- 5. Weekly teams (flow 3, step 4) ----------
function WeeklySection({ venue, onSaved }) {
  const [form, setForm] = useState({ pitchId: venue.pitches[0].id, teamName: '', dayOfWeek: 2, startHour: 20, startDate: todayLocal(), endDate: '' });
  const { busy, error, message, run } = useSaver(onSaved);
  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const weekly = venue.pitches.flatMap((p) => p.recurring.map((r) => ({ ...r, pitchName: p.name })));

  async function add(event) {
    event.preventDefault();
    const body = { ...form, dayOfWeek: Number(form.dayOfWeek), startHour: Number(form.startHour), endDate: form.endDate || null };
    const saved = await run(
      () => api(`/owner/pitches/${form.pitchId}/recurring`, { method: 'POST', body }),
      (result) => `Saved. ${result.created} game(s) added for the next 2 weeks.` +
        (result.skipped.length ? ` Already taken, so skipped: ${result.skipped.map(formatDateTime).join(', ')}.` : ''),
    );
    if (saved) setForm({ ...form, teamName: '' }); // ready for the next team
  }

  return (
    <section className="card">
      <h2>5. Weekly teams</h2>
      <p className="muted">Regular teams that play every week at the same time. Their games are booked automatically, 2 weeks ahead.</p>

      {weekly.length > 0 && (
        <ul className="timeline">
          {weekly.map((r) => (
            <li key={r.id}>
              <strong className="timeline-time">{hourText(r.startHour)}</strong>
              <div>
                <div>{r.teamName}</div>
                <div className="muted">Every {DAYS[r.dayOfWeek]} · {r.pitchName}</div>
              </div>
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => window.confirm(`Stop the weekly booking of ${r.teamName}? Their future games are cancelled.`) &&
                  run(() => api(`/owner/recurring/${r.id}`, { method: 'DELETE' }), 'Stopped. The slots are free again.')}>
                Stop
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="sub-card" onSubmit={add}>
        <h3>Add a weekly team</h3>
        <div className="form-grid">
          <label>Team name<input required value={form.teamName} onChange={update('teamName')} placeholder="e.g. Team Dardania" /></label>
          <PitchSelect venue={venue} value={form.pitchId} onChange={update('pitchId')} />
          <label>
            Every
            <select value={form.dayOfWeek} onChange={update('dayOfWeek')}>
              {WEEK_ORDER.map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}
            </select>
          </label>
          <label>
            At
            <select value={form.startHour} onChange={update('startHour')}>
              {HOURS.slice(0, 24).map((h) => <option key={h} value={h}>{hourText(h)}</option>)}
            </select>
          </label>
          <label>From<input type="date" required value={form.startDate} onChange={update('startDate')} /></label>
          <label>Until (optional)<input type="date" value={form.endDate} onChange={update('endDate')} /></label>
        </div>
        <ErrorMessage>{error}</ErrorMessage>
        <SuccessMessage>{message}</SuccessMessage>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add weekly team'}</button>
      </form>
    </section>
  );
}

// ---------- 6. Closed times (rule 10) ----------
function BlocksSection({ venue, onSaved }) {
  const [form, setForm] = useState({ pitchId: venue.pitches[0].id, date: todayLocal(), fromHour: 18, toHour: 22, reason: '' });
  const { busy, error, message, run } = useSaver(onSaved);
  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });
  const blocks = venue.pitches.flatMap((p) => p.blocks.map((b) => ({ ...b, pitchName: p.name })));

  function add(event) {
    event.preventDefault();
    const body = { ...form, fromHour: Number(form.fromHour), toHour: Number(form.toHour) };
    run(() => api(`/owner/pitches/${form.pitchId}/blocks`, { method: 'POST', body }), 'Closed. Players see these hours as not available.');
  }

  return (
    <section className="card">
      <h2>6. Close a pitch for a while</h2>
      <p className="muted">For maintenance or a tournament. Hours that already have a booking can't be closed: cancel that booking first.</p>

      {blocks.length > 0 && (
        <ul className="timeline">
          {blocks.map((b) => (
            <li key={b.id}>
              <strong className="timeline-time">⛔</strong>
              <div>
                <div>{formatDateTime(b.startsAt)} – {formatDateTime(b.endsAt)}</div>
                <div className="muted">{b.pitchName} · {b.reason}</div>
              </div>
              <button type="button" className="btn btn-secondary" disabled={busy}
                onClick={() => run(() => api(`/owner/blocks/${b.id}`, { method: 'DELETE' }), 'Open again.')}>
                Open again
              </button>
            </li>
          ))}
        </ul>
      )}

      <form className="sub-card" onSubmit={add}>
        <div className="form-grid">
          <PitchSelect venue={venue} value={form.pitchId} onChange={update('pitchId')} />
          <label>Day<input type="date" required value={form.date} min={todayLocal()} onChange={update('date')} /></label>
          <label>
            From
            <select value={form.fromHour} onChange={update('fromHour')}>
              {HOURS.slice(0, 24).map((h) => <option key={h} value={h}>{hourText(h)}</option>)}
            </select>
          </label>
          <label>
            Until
            <select value={form.toHour} onChange={update('toHour')}>
              {HOURS.slice(1).map((h) => <option key={h} value={h}>{h === 24 ? 'midnight' : hourText(h)}</option>)}
            </select>
          </label>
          <label className="form-wide">Reason<input required value={form.reason} maxLength={100} onChange={update('reason')} placeholder="e.g. Tournament" /></label>
        </div>
        <ErrorMessage>{error}</ErrorMessage>
        <SuccessMessage>{message}</SuccessMessage>
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Close these hours'}</button>
      </form>
    </section>
  );
}

function PitchSelect({ venue, value, onChange }) {
  return (
    <label>
      Pitch
      <select value={value} onChange={onChange}>
        {venue.pitches.map((p) => <option key={p.id} value={p.id}>{p.name} · {euro(p.priceCents)}</option>)}
      </select>
    </label>
  );
}
