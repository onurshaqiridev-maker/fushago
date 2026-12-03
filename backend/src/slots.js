// Works out which 1-hour slots are free on each pitch of a venue for one date.
// Rules from docs/rules-and-flows.md:
//   1. Slots are 1 hour, on the hour, within opening hours.
//   2. One booking per pitch per slot.
//   3. Players can book up to 14 days ahead, and no later than 30 minutes before the start.
//   9. The price comes from the pitch (evening "peak" price from peakFromHour).
//  10. Owners can block slots.
const prisma = require('./db');
const { todayLocal, addDays, dayOfWeek, localToUtc } = require('./time');

const DAYS_AHEAD = 14; // rule 3: today + the next 13 days
const LAST_MINUTE_MINUTES = 30; // rule 3: no booking later than 30 minutes before

const ONE_HOUR = 60 * 60 * 1000;

// Only these venues are shown to players (rule 13).
const VISIBLE_VENUE = {
  status: 'APPROVED',
  subscriptionStatus: { in: ['TRIAL', 'ACTIVE'] },
};

// The dates a player can choose: ['2026-12-03', '2026-12-04', ...]
function bookableDates() {
  const today = todayLocal();
  const dates = [];
  for (let i = 0; i < DAYS_AHEAD; i++) dates.push(addDays(today, i));
  return dates;
}

// Price of one slot in euro cents.
function priceForHour(pitch, hour) {
  const hasPeak = pitch.peakPriceCents != null && pitch.peakFromHour != null;
  return hasPeak && hour >= pitch.peakFromHour ? pitch.peakPriceCents : pitch.priceCents;
}

// venue must include its pitches and openingHours.
// Returns { openHour, closeHour, pitches: [{ ...pitch, slots: [{ hour, status, priceCents }] }] }
// status is 'free', 'taken' (booked or blocked) or 'past' (too late to book).
async function slotsForVenue(venue, dateStr) {
  const hours = venue.openingHours.find((h) => h.dayOfWeek === dayOfWeek(dateStr));
  const pitches = venue.pitches.filter((p) => p.isActive);

  // Closed that day: no slots at all.
  if (!hours) {
    return { openHour: null, closeHour: null, pitches: pitches.map((p) => ({ ...p, slots: [] })) };
  }

  const dayStart = localToUtc(dateStr, hours.openHour);
  const dayEnd = new Date(localToUtc(dateStr, hours.closeHour - 1).getTime() + ONE_HOUR);
  const pitchIds = pitches.map((p) => p.id);

  // Load everything that can take a slot, for the whole day, in 3 queries.
  const [bookings, blocks, weekly] = await Promise.all([
    prisma.booking.findMany({
      where: { pitchId: { in: pitchIds }, startsAt: { gte: dayStart, lt: dayEnd }, status: { not: 'CANCELLED' } },
    }),
    prisma.slotBlock.findMany({
      where: { pitchId: { in: pitchIds }, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } },
    }),
    prisma.recurringBooking.findMany({
      where: { pitchId: { in: pitchIds }, isActive: true, dayOfWeek: dayOfWeek(dateStr) },
    }),
  ]);

  const lastBookableMoment = Date.now() + LAST_MINUTE_MINUTES * 60 * 1000;

  const pitchesWithSlots = pitches.map((pitch) => {
    const slots = [];
    for (let hour = hours.openHour; hour < hours.closeHour; hour++) {
      const startsAt = localToUtc(dateStr, hour);
      const endsAt = new Date(startsAt.getTime() + ONE_HOUR);

      const isBooked = bookings.some(
        (b) => b.pitchId === pitch.id && b.startsAt.getTime() === startsAt.getTime()
      );
      const isBlocked = blocks.some(
        (b) => b.pitchId === pitch.id && b.startsAt < endsAt && b.endsAt > startsAt
      );
      const isWeeklyTeam = weekly.some(
        (r) =>
          r.pitchId === pitch.id &&
          r.startHour === hour &&
          r.startDate <= startsAt &&
          (r.endDate == null || r.endDate >= startsAt)
      );

      let status = 'free';
      if (startsAt.getTime() < lastBookableMoment) status = 'past';
      else if (isBooked || isBlocked || isWeeklyTeam) status = 'taken';

      slots.push({ hour, status, priceCents: priceForHour(pitch, hour) });
    }
    return { ...pitch, slots };
  });

  return { openHour: hours.openHour, closeHour: hours.closeHour, pitches: pitchesWithSlots };
}

module.exports = { VISIBLE_VENUE, bookableDates, slotsForVenue };
