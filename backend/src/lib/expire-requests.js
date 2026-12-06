// Booking requests nobody answered (rule 7).
// A request still PENDING 1 hour before its slot starts is declined automatically:
// - status → CANCELLED, and the slot is released (activeSlot = empty)
// - the player gets an email and NO strike (waiting was not their fault)
// Why 1 hour before and not at the start: the player still has time to find another
// pitch, and the freed slot can still be booked by others (until 30 minutes before).
// The owner can't answer after this deadline either (see routes/manage.js).
const prisma = require('../db');
const { REQUEST_ANSWER_HOURS_BEFORE } = require('./rules');
const { HOUR_MS } = require('./time');
const { emailRequestAnswer } = require('./request-emails');

const REASON = 'The venue did not answer the request in time (by 1 hour before the start).';
const CHECK_EVERY_MS = 60 * 1000; // once a minute

// Declines every request whose answer deadline has passed. Returns how many.
// `now` is an argument so tests can use a fixed clock.
async function declineExpiredRequests(now = new Date()) {
  const expired = await prisma.booking.findMany({
    // deadline = startsAt − 1 hour has passed  ⇔  startsAt ≤ now + 1 hour
    where: { status: 'PENDING', startsAt: { lte: new Date(now.getTime() + REQUEST_ANSWER_HOURS_BEFORE * HOUR_MS) } },
    include: { player: true, pitch: { include: { venue: true } } },
  });

  let declined = 0;
  for (const booking of expired) {
    // Only change it if it is STILL pending: if the owner answered a moment ago, their answer wins.
    const { count } = await prisma.booking.updateMany({
      where: { id: booking.id, status: 'PENDING' },
      data: { status: 'CANCELLED', activeSlot: null, cancelledAt: now, cancelledById: null, cancelReason: REASON },
    });
    if (count === 0) continue;

    declined += 1;
    await emailRequestAnswer(
      booking,
      'declined',
      `${booking.pitch.venue.name} did not answer your booking request in time, so it was cancelled.\n` +
        'This does not count as a strike. You can book another time on FushaGo.',
    );
  }
  return declined;
}

// Runs the check now and then every minute while the server is running.
function startExpiredRequestsTimer() {
  async function check() {
    try {
      const declined = await declineExpiredRequests();
      if (declined > 0) console.log(`Auto-declined ${declined} unanswered booking request(s).`);
    } catch (error) {
      console.error('Could not check expired booking requests:', error);
    }
  }
  check();
  return setInterval(check, CHECK_EVERY_MS);
}

module.exports = { declineExpiredRequests, startExpiredRequestsTimer, REASON };
