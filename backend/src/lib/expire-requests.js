// Booking requests nobody answered (rule 7).
// A request still PENDING when its slot starts is declined automatically:
// - status → CANCELLED, and the slot is released (activeSlot = empty)
// - the player gets an email and NO strike (waiting was not their fault)
// The owner can't answer a request once it has started anyway (see routes/manage.js).
const prisma = require('../db');
const { emailRequestAnswer } = require('./request-emails');

const REASON = 'The venue did not answer the request before the start time.';
const CHECK_EVERY_MS = 60 * 1000; // once a minute

// Declines every request that started without an answer. Returns how many.
// `now` is an argument so tests can use a fixed clock.
async function declineExpiredRequests(now = new Date()) {
  const expired = await prisma.booking.findMany({
    where: { status: 'PENDING', startsAt: { lte: now } },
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
