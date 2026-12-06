// Formatting money, dates and times. All venues are in Kosovo / North Macedonia,
// so times are always shown in that time zone, whatever the phone's setting.
const TIME_ZONE = 'Europe/Belgrade';

// 2500 → "€25.00"  (money is stored in euro cents)
export function euro(cents) {
  return new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(cents / 100);
}

// "2026-12-10T19:00:00Z" → "20:00"
export function formatTime(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit' });
}

// "2026-12-10T19:00:00Z" → "Thursday 10 December"
export function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-GB', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' });
}

// "2026-12-10T19:00:00Z" → "Thu 10 Dec, 20:00"
export function formatDateTime(iso) {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: TIME_ZONE, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

// "2026-12-10" → "Thu 10 Dec"
export function formatDay(dateStr) {
  return new Date(`${dateStr}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
}

// The local date of a moment, as "YYYY-MM-DD".
export function localDateOf(moment = new Date()) {
  // The Canadian format happens to be YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date(moment));
}

export function todayLocal() {
  return localDateOf(new Date());
}

// "2026-12-31" + 1 → "2027-01-01"
export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// The dates players may pick: today and the next 14 days (rule 3).
export function bookableDates() {
  const today = todayLocal();
  return Array.from({ length: 15 }, (_, i) => addDays(today, i));
}
