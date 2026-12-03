// Venue page: every pitch with its 1-hour slots for one date.
// Flow 1, step 3: free slots are green, taken slots are grey.
// Tapping a free slot shows the summary. Real booking comes in build step 3.
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useLanguage } from '../i18n.jsx';
import { getJson } from '../api.js';
import { formatDate, formatEuro, formatHour } from '../format.js';
import DateSelect from '../components/DateSelect.jsx';

const PLAYERS_FOR_SHARE = 10; // rule 12: price per person = slot price ÷ 10

function VenuePage() {
  const { id } = useParams();
  const { t, lang } = useLanguage();
  const [params, setParams] = useSearchParams();
  const [dates, setDates] = useState(null);
  const [venue, setVenue] = useState(null);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'notFound' | 'error'
  const [selected, setSelected] = useState(null); // { pitch, slot } the player tapped

  // Use the date from the address if it can still be booked, otherwise today.
  const date = dates?.includes(params.get('date')) ? params.get('date') : dates?.[0];

  // 1. Load the bookable dates once.
  useEffect(() => {
    getJson('/api/search-options')
      .then((options) => setDates(options.dates))
      .catch(() => setStatus('error'));
  }, []);

  // 2. Load the venue and its slots every time the date changes.
  useEffect(() => {
    if (!date) return;
    let ignore = false;
    setStatus('loading');
    setSelected(null);
    getJson(`/api/venues/${id}?date=${date}`)
      .then((data) => {
        if (ignore) return;
        setVenue(data);
        setStatus('ready');
      })
      .catch((error) => !ignore && setStatus(error.status === 404 ? 'notFound' : 'error'));
    return () => {
      ignore = true;
    };
  }, [id, date]);

  // "Back" keeps the same city and date on the home page.
  const backLink = venue ? `/?city=${encodeURIComponent(venue.city)}&date=${date}` : '/';

  return (
    <main className="venue-page">
      <Link to={backLink} className="back">{t('back')}</Link>

      {status === 'loading' && <p className="message">{t('loading')}</p>}
      {status === 'notFound' && <p className="message">{t('notFound')}</p>}
      {status === 'error' && <p className="message">{t('error')}</p>}

      {status === 'ready' && (
        <>
          <section className="venue-head">
            <h1>{venue.name}</h1>
            <p className="muted">{venue.address}, {venue.city}</p>
            {venue.description && <p className="description">{venue.description}</p>}
            <a href={`tel:${venue.phone.replace(/\s/g, '')}`} className="button-secondary">
              📞 {t('call')} · {venue.phone}
            </a>
          </section>

          <div className="search">
            <DateSelect dates={dates} value={date} onChange={(d) => setParams({ date: d }, { replace: true })} />
          </div>

          {venue.openHour == null ? (
            <p className="message">{t('closedDay')}</p>
          ) : (
            <>
              <Legend />
              {venue.pitches.map((pitch) => (
                <section key={pitch.id} className="pitch-card">
                  <h2>{pitch.name}</h2>
                  <p className="muted">
                    {t(pitch.surface === 'INDOOR' ? 'indoor' : 'outdoor')} · {t('aSide', pitch.playersPerSide)}
                  </p>
                  <div className="slot-grid">
                    {pitch.slots.map((slot) => {
                      const isSelected = selected?.pitch.id === pitch.id && selected?.slot.hour === slot.hour;
                      return (
                        <button
                          key={slot.hour}
                          type="button"
                          className={`slot slot-${slot.status}${isSelected ? ' slot-selected' : ''}`}
                          disabled={slot.status !== 'free'}
                          aria-pressed={isSelected}
                          onClick={() => setSelected({ pitch, slot })}
                        >
                          <strong>{formatHour(slot.hour)}</strong>
                          <span>{slot.status === 'free' ? formatEuro(slot.priceCents) : t(slot.status)}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}

              <Summary selected={selected} date={date} lang={lang} />
            </>
          )}
        </>
      )}
    </main>
  );
}

// Explains the colours of the slots.
function Legend() {
  const { t } = useLanguage();
  return (
    <ul className="legend">
      <li><span className="legend-box slot-free" /> {t('free')}</li>
      <li><span className="legend-box slot-taken" /> {t('taken')}</li>
    </ul>
  );
}

// The bar at the bottom: what the player picked, the price and the Book button.
function Summary({ selected, date, lang }) {
  const { t } = useLanguage();

  if (!selected) {
    return <div className="summary"><p>{t('pickSlot')}</p></div>;
  }

  const { pitch, slot } = selected;
  const perPersonCents = Math.round(slot.priceCents / PLAYERS_FOR_SHARE);

  return (
    // "summary-active" makes the bar stick to the bottom of the screen
    <div className="summary summary-active">
      <div className="summary-text">
        <strong>
          {pitch.name} · {formatDate(date, lang)} · {formatHour(slot.hour)}–{formatHour(slot.hour + 1)}
        </strong>
        <span>{formatEuro(slot.priceCents)} · {t('perPerson', formatEuro(perPersonCents))}</span>
        <span className="muted">{t('payAtVenue')}</span>
      </div>
      {/* Booking is build step 3. Until then the button is switched off. */}
      <button type="button" className="button-primary" disabled>{t('book')}</button>
      <p className="note">{t('bookingSoon')}</p>
    </div>
  );
}

export default VenuePage;
