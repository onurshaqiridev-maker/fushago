// Flow 3, step 1: the owner's venues, and a form to add a new one.
// A new venue waits for admin approval before players can see it.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.js';
import { BookingsSkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage } from '../components/Status.jsx';

const STATUS_TEXT = {
  PENDING: 'Waiting for approval',
  APPROVED: 'Visible to players',
  SUSPENDED: 'Suspended',
};

export default function OwnerVenues() {
  const [venues, setVenues] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/owner/venues')
      .then((data) => setVenues(data.venues))
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <ErrorMessage>{error}</ErrorMessage>;
  if (!venues) return <BookingsSkeleton title="My venues" />;

  return (
    <>
      <h1>My venues</h1>

      {venues.length === 0 && (
        <p className="muted">Add your venue in 3 steps: details → opening hours → pitches and prices. Then we check it and make it visible.</p>
      )}

      <ul className="list">
        {venues.map((venue) => (
          <li key={venue.id}>
            <Link className="card venue-card" to={`/owner/venues/${venue.id}`}>
              <div>
                <h3>{venue.name}</h3>
                <p className="muted">{venue.city} · {venue.pitches.length} pitch{venue.pitches.length === 1 ? '' : 'es'}</p>
                {venue.status === 'PENDING' && <SetupHint venue={venue} />}
              </div>
              <span className={`status venue-status-${venue.status.toLowerCase()}`}>{STATUS_TEXT[venue.status]}</span>
            </Link>
          </li>
        ))}
      </ul>

      <AddVenue />
    </>
  );
}

// Tells a new owner what is still missing before an admin can approve the venue.
function SetupHint({ venue }) {
  if (venue.openingHours.length === 0) return <p className="answer-by">Next: add your opening hours</p>;
  if (venue.pitches.length === 0) return <p className="answer-by">Next: add a pitch and its price</p>;
  return <p className="muted">Ready. The FushaGo team will check and approve it soon.</p>;
}

// The "add a venue" form. After saving, it opens the venue's set-up page.
export function AddVenue() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', city: '', address: '', phone: '', description: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const data = await api('/owner/venues', { method: 'POST', body: form });
      navigate(`/owner/venues/${data.venue.id}`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="card" onSubmit={save}>
      <h2>Add a venue</h2>
      <VenueFields form={form} update={update} />
      <ErrorMessage>{error}</ErrorMessage>
      <button type="submit" className="btn btn-primary btn-block" disabled={saving}>
        {saving ? 'Saving…' : 'Save and continue'}
      </button>
    </form>
  );
}

// Name, city, address, phone, description. Used to add and to edit a venue.
export function VenueFields({ form, update }) {
  return (
    <div className="form-grid">
      <label>Venue name<input required value={form.name} onChange={update('name')} placeholder="e.g. Arena Sport" /></label>
      <label>City<input required value={form.city} onChange={update('city')} placeholder="e.g. Prishtinë" /></label>
      <label>Address<input required value={form.address} onChange={update('address')} placeholder="Street and number" /></label>
      <label>Phone<input required type="tel" value={form.phone} onChange={update('phone')} placeholder="+383 44 123 456" /></label>
      <label className="form-wide">
        Description (optional)
        <textarea rows={3} maxLength={500} value={form.description || ''} onChange={update('description')}
          placeholder="Parking, changing rooms, showers…" />
      </label>
    </div>
  );
}
