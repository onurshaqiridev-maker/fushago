// Time helpers.
// Opening hours are written in local time ("Monday 16–24"), but the database
// stores moments in UTC. Kosovo and North Macedonia both use Central European
// Time (with summer time), so every venue uses this one time zone.
// We use Node's built-in Intl instead of an extra library.
const TIME_ZONE = 'Europe/Belgrade';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const formatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

// Splits a moment into its local (Prishtina / Skopje) date and time.
// Example: 2026-12-10T19:00:00Z → { date: '2026-12-10', hour: 20, minute: 0, ... }
function localParts(moment) {
  const parts = {};
  for (const p of formatter.formatToParts(moment)) parts[p.type] = p.value;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return {
    date,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    dayOfWeek: dayOfWeek(date),
  };
}

// 0 = Sunday ... 6 = Saturday, for a 'YYYY-MM-DD' string.
function dayOfWeek(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// How far local time is ahead of UTC at a given moment (1 h in winter, 2 h in summer).
function offsetMs(moment) {
  const p = localParts(moment);
  const [y, m, d] = p.date.split('-').map(Number);
  const asIfUtc = Date.UTC(y, m - 1, d, p.hour, p.minute, p.second);
  return asIfUtc - Math.floor(moment.getTime() / 1000) * 1000;
}

// Local date + hour → the real moment (a Date in UTC).
// Example: ('2026-12-10', 20) → 2026-12-10T19:00:00.000Z (winter: UTC+1)
function localToUtc(dateStr, hour) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour);
  let result = guess - offsetMs(new Date(guess));
  // Check again in case summer time starts or ends between the guess and the result.
  result = guess - offsetMs(new Date(result));
  return new Date(result);
}

// Today's date in local time, as 'YYYY-MM-DD'.
function todayLocal(now = new Date()) {
  return localParts(now).date;
}

// Adds whole days to a 'YYYY-MM-DD' string.
function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

// True if the text is a real calendar date like '2026-12-10'.
function isValidDateString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

module.exports = {
  TIME_ZONE,
  HOUR_MS,
  DAY_MS,
  localParts,
  dayOfWeek,
  localToUtc,
  todayLocal,
  addDays,
  isValidDateString,
};
