// Albanian + English text for the whole website.
// To change a sentence, edit it here, in both languages.
// Some entries are small functions, because the text depends on a number.
import { createContext, useContext, useEffect, useState } from 'react';

const TEXTS = {
  sq: {
    switchTo: 'EN', // the button shows the OTHER language
    switchLabel: 'Switch to English',

    // Landing page
    heroTitle: 'Fusha jote, në një klik.',
    heroSubtitle: 'Your pitch, one tap away.',
    heroText: 'Shiko cilat fusha janë të lira dhe rezervo në 30 sekonda. Pa telefonata, pa orare të humbura.',
    city: 'Qyteti',
    allCities: 'Të gjitha qytetet',
    date: 'Data',
    today: 'Sot',
    tomorrow: 'Nesër',
    results: 'Fushat',
    noVenues: 'Ende s’ka fusha këtu. Provo një qytet tjetër.',
    freeSlots: (n) => (n === 0 ? 'Plot' : n === 1 ? '1 orë e lirë' : `${n} orë të lira`),
    closedThatDay: 'Mbyllur këtë ditë',
    pitchCount: (n) => (n === 1 ? '1 fushë' : `${n} fusha`),
    fromPrice: (price) => `nga ${price}/orë`,
    openHours: (from, to) => `Hapur ${from}–${to}`,
    seeTimes: 'Shiko oraret',
    artTime: 'Sonte 20:00',
    artPitch: 'Fusha 1 · E lirë',

    // Venue page
    back: '← Të gjitha fushat',
    call: 'Telefono',
    indoor: 'E mbuluar',
    outdoor: 'E hapur',
    aSide: (n) => `${n} kundër ${n}`,
    free: 'E lirë',
    taken: 'E zënë',
    past: 'Kaloi',
    closedDay: 'Kjo fushë është e mbyllur në këtë ditë. Zgjidh një datë tjetër.',
    pickSlot: 'Zgjidh një orë të lirë (jeshile).',
    perPerson: (price) => `≈ ${price} për person (10 lojtarë)`,
    payAtVenue: 'Paguan në fushë, me para ose kartë.',
    book: 'Rezervo',
    bookingSoon: 'Rezervimi online vjen së shpejti. Deri atëherë, telefono fushën.',
    notFound: 'Kjo fushë nuk u gjet.',

    // Shared
    loading: 'Duke ngarkuar…',
    error: 'Diçka shkoi keq. Provo përsëri pas pak.',
  },

  en: {
    switchTo: 'SQ',
    switchLabel: 'Kalo në shqip',

    heroTitle: 'Your pitch, one tap away.',
    heroSubtitle: 'Fusha jote, në një klik.',
    heroText: 'See which pitches are free and book in 30 seconds. No phone calls, no lost slots.',
    city: 'City',
    allCities: 'All cities',
    date: 'Date',
    today: 'Today',
    tomorrow: 'Tomorrow',
    results: 'Pitches',
    noVenues: 'No pitches here yet. Try another city.',
    freeSlots: (n) => (n === 0 ? 'Fully booked' : n === 1 ? '1 free hour' : `${n} free hours`),
    closedThatDay: 'Closed on this day',
    pitchCount: (n) => (n === 1 ? '1 pitch' : `${n} pitches`),
    fromPrice: (price) => `from ${price}/hour`,
    openHours: (from, to) => `Open ${from}–${to}`,
    seeTimes: 'See times',
    artTime: 'Tonight 20:00',
    artPitch: 'Pitch 1 · Free',

    back: '← All pitches',
    call: 'Call',
    indoor: 'Indoor',
    outdoor: 'Outdoor',
    aSide: (n) => `${n}-a-side`,
    free: 'Free',
    taken: 'Taken',
    past: 'Too late',
    closedDay: 'This venue is closed on this day. Pick another date.',
    pickSlot: 'Pick a free hour (green).',
    perPerson: (price) => `≈ ${price} per person (10 players)`,
    payAtVenue: 'You pay at the venue, cash or card.',
    book: 'Book',
    bookingSoon: 'Online booking is coming soon. Until then, call the venue.',
    notFound: 'This venue wasn’t found.',

    loading: 'Loading…',
    error: 'Something went wrong. Try again in a moment.',
  },
};

const LanguageContext = createContext(null);

// Wrap the whole app in this, so every page can read the language.
export function LanguageProvider({ children }) {
  // Albanian by default; remember the visitor's choice for next time.
  const [lang, setLang] = useState(() => localStorage.getItem('fushago-lang') || 'sq');

  useEffect(() => {
    localStorage.setItem('fushago-lang', lang);
    document.documentElement.lang = lang; // helps screen readers and Google
  }, [lang]);

  // t('city') → 'Qyteti'. t('freeSlots', 3) → '3 orë të lira'.
  function t(key, ...args) {
    const text = TEXTS[lang][key];
    return typeof text === 'function' ? text(...args) : text;
  }

  const toggle = () => setLang(lang === 'sq' ? 'en' : 'sq');

  return (
    <LanguageContext.Provider value={{ lang, t, toggle }}>
      {children}
    </LanguageContext.Provider>
  );
}

// Use inside any component:  const { t, lang } = useLanguage();
// eslint-disable-next-line react-refresh/only-export-components
export function useLanguage() {
  return useContext(LanguageContext);
}
