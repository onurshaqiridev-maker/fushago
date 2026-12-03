// Date and time helpers.
// All venues are in Kosovo or North Macedonia, which use the same clock as Belgrade.
// Dates are written as text 'YYYY-MM-DD' (e.g. '2026-12-03'), hours as numbers (20 = 20:00).
// The database stores times in UTC, so we convert local times before comparing.

const TIME_ZONE = 'Europe/Belgrade';

// Today's date at the venues, e.g. '2026-12-03'.
function todayLocal(now = new Date()) {
  // 'en-CA' happens to write dates as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

// '2026-12-03' + 2 days = '2026-12-05'
function addDays(dateStr, days) {
  const date = new Date(`${dateStr}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// 0 = Sunday, 1 = Monday ... 6 = Saturday (same numbers as OpeningHours.dayOfWeek)
function dayOfWeek(dateStr) {
  return new Date(`${dateStr}T12:00:00Z`).getUTCDay();
}

// How many minutes the venue clock is ahead of UTC at this moment (60 in winter, 120 in summer).
function offsetMinutes(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const localAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((localAsUtc - date.getTime()) / 60000);
}

// Local date + hour at the venue → the real moment (a Date in UTC).
// Example: ('2026-12-03', 20) → 2026-12-03T19:00:00Z in winter.
function localToUtc(dateStr, hour) {
  const guess = new Date(`${dateStr}T00:00:00Z`);
  guess.setUTCHours(hour);
  return new Date(guess.getTime() - offsetMinutes(guess) * 60000);
}

module.exports = { TIME_ZONE, todayLocal, addDays, dayOfWeek, localToUtc };
