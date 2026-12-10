// FushaGo business rules from docs/rules-and-flows.md, as small functions.
// Each one takes `now` as an argument so tests can use a fixed clock.
const { HOUR_MS, DAY_MS, localParts } = require('./time');

const MIN_MINUTES_BEFORE_START = 30; // rule 3
const MAX_DAYS_AHEAD = 14; // rule 3
const MAX_FUTURE_BOOKINGS = 2; // rule 4
const FREE_CANCEL_HOURS = 6; // rule 5 (shown in the summary)
const STRIKE_LIMIT = 2; // rule 7
const STRIKE_WINDOW_DAYS = 60; // rule 7
const REQUEST_MIN_HOURS_BEFORE = 2; // rule 7: requests must be made at least 2 h before the start
const REQUEST_ANSWER_HOURS_BEFORE = 1; // rule 7: the owner must answer by 1 h before, or it is declined
const DEFAULT_PLAYERS = 10; // rule 12
const LATE_CANCEL_POINTS = 0.5; // rule 5: a late cancellation = ½ strike
const NO_SHOW_POINTS = 1; // rule 6: a no-show = 1 strike
const MARK_WINDOW_HOURS = 24; // rule 6 + flow 3 step 7: mark within 24 h after the slot, else it counts as Played
const TRIAL_MONTHS = 3; // flow 3, step 5: 3-month free trial after admin approval
const REMINDER_HOURS_BEFORE = 3; // flow 2, step 1: reminder email 3 hours before the game

// Statuses that hold a slot and count as a "future booking".
const ACTIVE_STATUSES = ['PENDING', 'CONFIRMED'];

// Rule 13: a venue takes bookings only when approved and its subscription
// (or free trial) is active. Use this inside Prisma `where` queries.
function bookableVenueWhere(now = new Date()) {
  return {
    status: 'APPROVED',
    OR: [
      { subscriptionStatus: 'ACTIVE' },
      { subscriptionStatus: 'TRIAL', OR: [{ trialEndsAt: null }, { trialEndsAt: { gt: now } }] },
    ],
  };
}

// Rule 3: at least 30 minutes before the start, at most 14 days ahead.
// Returns an error message, or null if the time is fine.
function bookingWindowError(startsAt, now = new Date()) {
  const msUntilStart = startsAt.getTime() - now.getTime();
  if (msUntilStart < MIN_MINUTES_BEFORE_START * 60 * 1000) {
    return 'Too late to book this slot. You can book until 30 minutes before the start.';
  }
  if (msUntilStart > MAX_DAYS_AHEAD * DAY_MS) {
    return 'You can book up to 14 days ahead.';
  }
  return null;
}

// Rule 1: slots start on the hour and lie inside that day's opening hours.
// `openingHours` is the list of the venue's OpeningHours rows.
// Returns an error message, or null if the slot is fine.
function slotTimeError(startsAt, openingHours) {
  const local = localParts(startsAt);
  if (local.minute !== 0 || local.second !== 0 || startsAt.getUTCMilliseconds() !== 0) {
    return 'Slots start on the hour (for example 18:00 or 19:00).';
  }
  const today = openingHours.find((h) => h.dayOfWeek === local.dayOfWeek);
  if (!today || local.hour < today.openHour || local.hour >= today.closeHour) {
    return 'The venue is closed at that time.';
  }
  return null;
}

// Rule 9: the price depends on the hour (normal or evening "peak" price).
function priceForHour(pitch, hour) {
  const hasPeak = pitch.peakPriceCents != null && pitch.peakFromHour != null;
  return hasPeak && hour >= pitch.peakFromHour ? pitch.peakPriceCents : pitch.priceCents;
}

// Rule 7: 2 or more strike points within the last 60 days → booking becomes a request.
function needsApproval(strikes, now = new Date()) {
  const since = now.getTime() - STRIKE_WINDOW_DAYS * DAY_MS;
  const points = strikes
    .filter((s) => s.createdAt.getTime() >= since)
    .reduce((sum, s) => sum + s.points, 0);
  return points >= STRIKE_LIMIT;
}

// Rule 5: free cancellation until 6 hours before the start.
function cancellationDeadline(startsAt) {
  return new Date(startsAt.getTime() - FREE_CANCEL_HOURS * HOUR_MS);
}

// Rule 5: cancelling less than 6 hours before the start is "late" (½ strike).
function isLateCancel(startsAt, now = new Date()) {
  return now.getTime() > cancellationDeadline(startsAt).getTime();
}

// Rule 6: owner/staff can mark Played or No-show from the start of the slot
// until 24 hours after it ended. Returns an error message, or null if allowed.
function markWindowError(booking, now = new Date()) {
  if (now < booking.startsAt) return 'You can mark this after the game has started.';
  if (now.getTime() > booking.endsAt.getTime() + MARK_WINDOW_HOURS * HOUR_MS) {
    return 'Too late: games can be marked only within 24 hours. It counts as Played.';
  }
  return null;
}

// Flow 3, step 5: the free trial ends 3 months after approval.
function trialEnd(approvedAt) {
  const end = new Date(approvedAt);
  end.setUTCMonth(end.getUTCMonth() + TRIAL_MONTHS);
  return end;
}

// Flow 2, step 1: when the reminder email goes out (3 hours before the start).
function reminderTime(startsAt) {
  return new Date(startsAt.getTime() - REMINDER_HOURS_BEFORE * HOUR_MS);
}

// Rule 7: the owner must answer a request by this moment (1 hour before the start).
// After it, the request is declined automatically (see lib/expire-requests.js).
// This gives the player time to find another pitch, and the slot can still be booked by others.
function requestAnswerDeadline(startsAt) {
  return new Date(startsAt.getTime() - REQUEST_ANSWER_HOURS_BEFORE * HOUR_MS);
}

// Rule 7: a request must be made at least 2 hours before the start,
// so the owner always has at least 1 hour to answer it.
function requestTooLate(startsAt, now = new Date()) {
  return startsAt.getTime() - now.getTime() < REQUEST_MIN_HOURS_BEFORE * HOUR_MS;
}

// Rule 2: the value saved in Booking.activeSlot. It is unique in the database,
// so two active bookings for the same pitch and hour are impossible.
function activeSlotKey(pitchId, startsAt) {
  return `${pitchId}:${startsAt.toISOString()}`;
}

// Rule 12: per-person price for the WhatsApp message (information only).
function perPersonCents(priceCents, playersPerSide) {
  const players = playersPerSide ? playersPerSide * 2 : DEFAULT_PLAYERS;
  return Math.round(priceCents / players);
}

module.exports = {
  MAX_DAYS_AHEAD,
  MAX_FUTURE_BOOKINGS,
  STRIKE_WINDOW_DAYS,
  REQUEST_MIN_HOURS_BEFORE,
  REQUEST_ANSWER_HOURS_BEFORE,
  ACTIVE_STATUSES,
  LATE_CANCEL_POINTS,
  NO_SHOW_POINTS,
  MARK_WINDOW_HOURS,
  REMINDER_HOURS_BEFORE,
  bookableVenueWhere,
  bookingWindowError,
  slotTimeError,
  priceForHour,
  needsApproval,
  cancellationDeadline,
  isLateCancel,
  markWindowError,
  trialEnd,
  reminderTime,
  requestAnswerDeadline,
  requestTooLate,
  activeSlotKey,
  perPersonCents,
};
