// Small helpers to show prices, hours and dates nicely.

// 2500 → '€25', 2550 → '€25.50' (money is stored in euro cents)
export function formatEuro(cents) {
  const euros = cents / 100;
  return Number.isInteger(euros) ? `€${euros}` : `€${euros.toFixed(2)}`;
}

// 9 → '09:00', 24 → '24:00'
export function formatHour(hour) {
  return `${String(hour).padStart(2, '0')}:00`;
}

// Short day and month names. We write them ourselves because some browsers
// (e.g. Chrome) don't know Albanian date names and would show English.
const NAMES = {
  sq: {
    days: ['Die', 'Hën', 'Mar', 'Mër', 'Enj', 'Pre', 'Sht'],
    months: ['Jan', 'Shk', 'Mar', 'Pri', 'Maj', 'Qer', 'Kor', 'Gus', 'Sht', 'Tet', 'Nën', 'Dhj'],
  },
  en: {
    days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  },
};

// '2026-12-04' → 'Pre, 4 Dhj' (Albanian) or 'Fri, 4 Dec' (English)
export function formatDate(dateStr, lang) {
  const date = new Date(`${dateStr}T12:00:00Z`); // the venue's date; read it in UTC so it doesn't shift
  const names = NAMES[lang] || NAMES.en;
  return `${names.days[date.getUTCDay()]}, ${date.getUTCDate()} ${names.months[date.getUTCMonth()]}`;
}

// A saved moment (from the server) in the visitor's own time → 'Enj, 3 Dhj, 20:09'
export function formatDateTime(isoString, lang) {
  const moment = new Date(isoString);
  const pad = (n) => String(n).padStart(2, '0');
  const localDate = `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
  return `${formatDate(localDate, lang)}, ${pad(moment.getHours())}:${pad(moment.getMinutes())}`;
}
