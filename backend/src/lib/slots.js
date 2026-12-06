// Works out the 1-hour slots of every pitch of a venue on one day,
// and whether each one is free (flow 1, steps 2–3).
const prisma = require('../db');
const { HOUR_MS, localToUtc, dayOfWeek, addDays } = require('./time');
const { bookingWindowError, priceForHour, requestTooLate } = require('./rules');

// `venue` must include `pitches` and `openingHours`.
// Returns the pitches, each with a list of slots:
//   { startsAt, endsAt, hour, priceCents, state }
// state is one of:
//   'free'        – can be booked
//   'taken'       – someone already booked it
//   'blocked'     – the owner closed it (maintenance, tournament)
//   'unavailable' – too soon (less than 30 min) or too far ahead (more than 14 days);
//                   for a player who needs approval (rule 7) also less than 2 hours ahead
async function slotsForVenue(venue, dateStr, now = new Date(), { needsApproval = false } = {}) {
  const pitches = venue.pitches.filter((p) => p.isActive);
  const hours = venue.openingHours.find((h) => h.dayOfWeek === dayOfWeek(dateStr));
  if (!hours || pitches.length === 0) {
    return pitches.map((p) => ({ ...pitchInfo(p), slots: [] }));
  }

  const dayStart = localToUtc(dateStr, 0);
  const dayEnd = localToUtc(addDays(dateStr, 1), 0);
  const pitchIds = pitches.map((p) => p.id);

  // Everything that already uses this day: bookings (except cancelled ones) and blocks.
  const [bookings, blocks] = await Promise.all([
    prisma.booking.findMany({
      where: {
        pitchId: { in: pitchIds },
        startsAt: { gte: dayStart, lt: dayEnd },
        status: { not: 'CANCELLED' },
      },
      select: { pitchId: true, startsAt: true }, // never who booked: visitors can see this
    }),
    prisma.slotBlock.findMany({
      where: { pitchId: { in: pitchIds }, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } },
    }),
  ]);

  const taken = new Set(bookings.map((b) => `${b.pitchId}:${b.startsAt.getTime()}`));

  return pitches.map((pitch) => {
    const slots = [];
    for (let hour = hours.openHour; hour < hours.closeHour; hour++) {
      const startsAt = localToUtc(dateStr, hour);
      const endsAt = new Date(startsAt.getTime() + HOUR_MS);

      let state = 'free';
      if (taken.has(`${pitch.id}:${startsAt.getTime()}`)) state = 'taken';
      else if (blocks.some((b) => b.pitchId === pitch.id && b.startsAt < endsAt && b.endsAt > startsAt)) state = 'blocked';
      else if (bookingWindowError(startsAt, now)) state = 'unavailable';
      else if (needsApproval && requestTooLate(startsAt, now)) state = 'unavailable';

      slots.push({ startsAt, endsAt, hour, priceCents: priceForHour(pitch, hour), state });
    }
    return { ...pitchInfo(pitch), slots };
  });
}

// Only the pitch details players may see.
function pitchInfo(pitch) {
  return {
    id: pitch.id,
    name: pitch.name,
    surface: pitch.surface,
    playersPerSide: pitch.playersPerSide,
  };
}

module.exports = { slotsForVenue };
