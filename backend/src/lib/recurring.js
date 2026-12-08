// Weekly bookings for regular teams (flow 3, step 4), e.g. "every Tuesday 20:00, Team Dardania".
// A RecurringBooking is the rule; real Booking rows are made from it for the next 14 days,
// so the slots show as taken for players. The server runs this every hour, so the
// 14-day window keeps moving forward.
const prisma = require('../db');
const { HOUR_MS, localToUtc, todayLocal, addDays, dayOfWeek, localParts } = require('./time');
const { MAX_DAYS_AHEAD, priceForHour, activeSlotKey } = require('./rules');

const RUN_EVERY_MS = 60 * 60 * 1000; // once an hour

// Makes the missing bookings of one weekly booking (or of all active ones when
// `recurringId` is empty). Returns { created, skipped } where `skipped` lists the
// start times that were already taken or blocked.
async function generateRecurringBookings({ now = new Date(), recurringId } = {}) {
  const rules = await prisma.recurringBooking.findMany({
    where: { isActive: true, ...(recurringId ? { id: recurringId } : {}) },
    include: { pitch: { include: { venue: true } } },
  });

  let created = 0;
  const skipped = [];
  const today = todayLocal(now);

  for (const rule of rules) {
    const firstDate = localParts(rule.startDate).date;
    const lastDate = rule.endDate ? localParts(rule.endDate).date : null;

    for (let i = 0; i <= MAX_DAYS_AHEAD; i++) {
      const date = addDays(today, i);
      if (dayOfWeek(date) !== rule.dayOfWeek || date < firstDate || (lastDate && date > lastDate)) continue;

      const startsAt = localToUtc(date, rule.startHour);
      if (startsAt <= now) continue;
      const endsAt = new Date(startsAt.getTime() + HOUR_MS);

      // Already made for this week (even if it was cancelled later: don't bring it back).
      const exists = await prisma.booking.findFirst({ where: { recurringId: rule.id, startsAt } });
      if (exists) continue;

      const block = await prisma.slotBlock.findFirst({
        where: { pitchId: rule.pitchId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
      });
      if (block) {
        skipped.push(startsAt);
        continue;
      }

      try {
        await prisma.booking.create({
          data: {
            pitchId: rule.pitchId,
            playerId: null, // a team, not a FushaGo player account
            guestName: rule.teamName,
            createdById: rule.pitch.venue.ownerId,
            startsAt,
            endsAt,
            priceCents: priceForHour(rule.pitch, rule.startHour),
            status: 'CONFIRMED',
            activeSlot: activeSlotKey(rule.pitchId, startsAt), // unique: a player already booked it → P2002
            recurringId: rule.id,
          },
        });
        created += 1;
      } catch (error) {
        if (error.code !== 'P2002') throw error;
        skipped.push(startsAt); // a player booked this hour first
      }
    }
  }
  return { created, skipped };
}

// Runs now and then every hour while the server is running.
function startRecurringTimer() {
  async function run() {
    try {
      const { created } = await generateRecurringBookings();
      if (created > 0) console.log(`Added ${created} weekly booking(s).`);
    } catch (error) {
      console.error('Could not add weekly bookings:', error);
    }
  }
  run();
  return setInterval(run, RUN_EVERY_MS);
}

module.exports = { generateRecurringBookings, startRecurringTimer };
