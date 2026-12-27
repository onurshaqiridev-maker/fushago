// Flow 1, step 2: choose a city and a date → see venues with free slots.
// The choice is kept in the address (?city=…&date=…) so it can be shared.
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { bookableDates, formatDay, todayLocal } from '../format.js';
import { SuggestionsSkeleton, VenueCardsSkeleton } from '../components/Skeleton.jsx';
import { ErrorMessage } from '../components/Status.jsx';
import VenuePhoto from '../components/VenuePhoto.jsx';

const AskGame = lazy(() => import('../components/AskGame.jsx')); // downloaded when the box is opened

export default function FindPitch() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth(); // free-slot counts depend on who is signed in (rule 7)
  const [cities, setCities] = useState(null);
  const [venues, setVenues] = useState(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(params.get('ask') === '1');

  const dates = bookableDates();
  const date = dates.includes(params.get('date')) ? params.get('date') : todayLocal();
  const city = params.get('city') || cities?.[0] || '';

  // Load the list of cities once.
  useEffect(() => {
    api('/cities')
      .then((data) => setCities(data.cities))
      .catch((err) => setError(err.message));
  }, []);

  // Load the venues each time the city or date changes.
  useEffect(() => {
    if (!city) return;
    let cancelled = false; // ignore old answers if the user changes the choice quickly
    setVenues(null);
    setError('');
    api(`/venues?city=${encodeURIComponent(city)}&date=${date}`)
      .then((data) => !cancelled && setVenues(data.venues))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [city, date, user?.id]);

  function choose(changes) {
    setParams({ city, date, ...changes });
  }

  return (
    <>
      <h1>Find a pitch</h1>

      {/* AI helper: for players (and visitors, who are asked to sign in) */}
      {(!user || user.role === 'PLAYER') && (
        <section className="card ask">
          <button type="button" className="ask-toggle" aria-expanded={asking} onClick={() => setAsking(!asking)}>
            <span><strong>✨ Describe your game</strong><span className="muted">Type what you want, AI finds the free slots</span></span>
            <span className="chevron" aria-hidden="true">⌄</span>
          </button>
          {asking && <Suspense fallback={<SuggestionsSkeleton />}><AskGame /></Suspense>}
        </section>
      )}

      <div className="card filters">
        <label>
          City
          <select value={city} onChange={(e) => choose({ city: e.target.value })} disabled={!cities}>
            {cities?.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>
          Date
          <select value={date} onChange={(e) => choose({ date: e.target.value })}>
            {dates.map((d, i) => (
              <option key={d} value={d}>{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatDay(d)}</option>
            ))}
          </select>
        </label>
      </div>

      <ErrorMessage>{error}</ErrorMessage>

      {!error && cities?.length === 0 && <p className="empty">No venues on FushaGo yet. Come back soon!</p>}
      {!error && !venues && cities?.length !== 0 && <VenueCardsSkeleton />}
      {venues?.length === 0 && <p className="empty">No venues in {city} yet.</p>}

      <ul className="list">
        {venues?.map((venue, i) => (
          <li key={venue.id}>
            <Link className="card venue-card" to={`/venues/${venue.id}?date=${date}`}>
              <VenuePhoto className="venue-thumb" url={venue.photo} eager={i < 2} />
              <div className="venue-card-text">
                <h2>{venue.name}</h2>
                <p className="muted">{venue.address}</p>
                <p className="muted">{venue.pitchCount} {venue.pitchCount === 1 ? 'pitch' : 'pitches'}</p>
              </div>
              {venue.freeSlots > 0 ? (
                <span className="free-badge">{venue.freeSlots} free</span>
              ) : (
                <span className="full-badge">Full</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
