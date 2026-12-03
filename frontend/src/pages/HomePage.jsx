// Home page: choose a city and a date, see the venues and how many hours are free.
// Flow 1, step 2 in docs/rules-and-flows.md.
// The city and date are kept in the address (?city=...&date=...), so the
// browser's Back button and shared links keep the same search.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useLanguage } from '../i18n.jsx';
import { getJson } from '../api.js';
import { formatEuro, formatHour } from '../format.js';
import DateSelect from '../components/DateSelect.jsx';
import PitchArt from '../PitchArt.jsx';

function HomePage() {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const [options, setOptions] = useState(null); // { cities: [...], dates: [...] }
  const [venues, setVenues] = useState(null); // null = still loading
  const [hasError, setHasError] = useState(false);

  const city = params.get('city') || '';
  // Use the date from the address if it can still be booked, otherwise today.
  const date = options?.dates.includes(params.get('date')) ? params.get('date') : options?.dates[0];

  // 1. Load the cities and dates once.
  useEffect(() => {
    getJson('/api/search-options')
      .then(setOptions)
      .catch(() => setHasError(true));
  }, []);

  // 2. Load the venues every time the city or date changes.
  useEffect(() => {
    if (!date) return;
    let ignore = false; // stops an old, slow answer from replacing a newer one
    setVenues(null);
    const query = new URLSearchParams({ date });
    if (city) query.set('city', city);
    getJson(`/api/venues?${query}`)
      .then((data) => !ignore && setVenues(data))
      .catch(() => !ignore && setHasError(true));
    return () => {
      ignore = true;
    };
  }, [city, date]);

  // Save a new city or date in the address.
  function change(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true });
  }

  return (
    <main>
      <section className="hero">
        <div className="hero-text">
          <h1>{t('heroTitle')}</h1>
          <p className="tagline">{t('heroSubtitle')}</p>
          <p className="lead">{t('heroText')}</p>

          {options && (
            <div className="search">
              <label className="field">
                <span>{t('city')}</span>
                <select value={city} onChange={(e) => change('city', e.target.value)}>
                  <option value="">{t('allCities')}</option>
                  {options.cities.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </label>
              <DateSelect dates={options.dates} value={date} onChange={(d) => change('date', d)} />
            </div>
          )}
        </div>
        <PitchArt />
      </section>

      <section className="results" aria-live="polite">
        <h2>{t('results')}</h2>
        {hasError && <p className="message">{t('error')}</p>}
        {!hasError && !venues && <p className="message">{t('loading')}</p>}
        {venues?.length === 0 && <p className="message">{t('noVenues')}</p>}

        <ul className="venue-list">
          {venues?.map((venue) => (
            <li key={venue.id}>
              <VenueCard venue={venue} date={date} />
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

// One venue in the list. The whole card is a link to the venue page.
function VenueCard({ venue, date }) {
  const { t } = useLanguage();
  const isClosed = venue.openHour == null;

  return (
    <Link to={`/venues/${venue.id}?date=${date}`} className="venue-card">
      <div>
        <h3>{venue.name}</h3>
        <p className="muted">{venue.address}, {venue.city}</p>
        <p className="muted">
          {t('pitchCount', venue.pitchCount)}
          {venue.fromPriceCents != null && ` · ${t('fromPrice', formatEuro(venue.fromPriceCents))}`}
        </p>
        {!isClosed && (
          <p className="muted">{t('openHours', formatHour(venue.openHour), formatHour(venue.closeHour))}</p>
        )}
      </div>
      <div className="venue-card-side">
        {isClosed ? (
          <span className="pill pill-grey">{t('closedThatDay')}</span>
        ) : (
          <span className={venue.freeSlots > 0 ? 'pill pill-lime' : 'pill pill-grey'}>
            {t('freeSlots', venue.freeSlots)}
          </span>
        )}
        <span className="see-times">{t('seeTimes')} →</span>
      </div>
    </Link>
  );
}

export default HomePage;
