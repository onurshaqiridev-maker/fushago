// Venue bookings for owners, staff and admins.
// - Flow 1, step 7: "the owner sees the booking in their dashboard".
// - Rule 7: bookings of players with 2 strikes are PENDING requests that the
//   OWNER approves or declines ("approve booking requests" is an owner right in
//   docs/rules-and-flows.md; staff and admins can see requests but not answer them).
const express = require('express');
const prisma = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { todayLocal, addDays, localToUtc, isValidDateString } = require('../lib/time');
const { emailRequestAnswer } = require('../lib/request-emails');
const { emailPlayerOwnerCancelled } = require('../lib/flow2-emails');
const { requireRole } = require('../middleware/auth');
const v = require('../lib/validate');
const { requestAnswerDeadline, REQUEST_ANSWER_HOURS_BEFORE, markWindowError, NO_SHOW_POINTS } = require('../lib/rules');
const { sendEmail } = require('../lib/mailer');
const { TIME_ZONE } = require('../lib/time');
const { HOUR_MS } = require('../lib/time');

const router = express.Router();

// Which venues may this user see? The answer becomes part of the database query,
// so an owner can never load another owner's venue.
function venuesWhere(user) {
  if (user.role === 'ADMIN') return {}; // admins see everything (support)
  if (user.role === 'OWNER') return { ownerId: user.id }; // only their own venues
  if (user.role === 'STAFF') return { staff: { some: { userId: user.id } } }; // only where they work
  throw new HttpError(403, 'Your account is not allowed to do this.');
}

// What owners and staff see about one booking.
function manageView(booking, pitch, venue) {
  return {
    id: booking.id,
    status: booking.status,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    priceCents: booking.priceCents,
    cancelReason: booking.cancelReason,
    comingAt: booking.comingAt, // flow 2: the player tapped "We're coming"
    isWeekly: booking.recurringId !== null, // flow 3: made from a weekly booking
    // Rule 7: the owner must answer a request by this time.
    answerBy: booking.status === 'PENDING' ? requestAnswerDeadline(booking.startsAt) : null,
    pitch: { id: pitch.id, name: pitch.name },
    venue: { id: venue.id, name: venue.name },
    // Who booked: a registered player, or a walk-in guest name.
    player: booking.player || { name: booking.guestName || 'Walk-in', phone: null, email: null },
  };
}

const playerSelect = { select: { name: true, phone: true, email: true } };

// GET /api/manage/bookings?date=2026-12-10
router.get(
  '/bookings',
  asyncHandler(async (req, res) => {
    const date = req.query.date === undefined ? todayLocal() : req.query.date;
    if (!isValidDateString(date)) throw new HttpError(400, 'Date must look like 2026-12-31.');

    const dayStart = localToUtc(date, 0);
    const dayEnd = localToUtc(addDays(date, 1), 0);

    const venues = await prisma.venue.findMany({
      where: venuesWhere(req.user),
      orderBy: { name: 'asc' },
      include: {
        pitches: {
          orderBy: { id: 'asc' },
          include: {
            bookings: {
              where: { startsAt: { gte: dayStart, lt: dayEnd } },
              orderBy: { startsAt: 'asc' },
              include: { player: playerSelect },
            },
          },
        },
      },
    });

    res.json({
      date,
      venues: venues.map((venue) => ({
        id: venue.id,
        name: venue.name,
        city: venue.city,
        status: venue.status,
        bookings: venue.pitches
          .flatMap((pitch) => pitch.bookings.map((b) => manageView(b, pitch, venue)))
          .sort((a, b) => a.startsAt - b.startsAt),
      })),
    });
  }),
);

// GET /api/manage/requests  → upcoming PENDING bookings at the venues this user may see
router.get(
  '/requests',
  asyncHandler(async (req, res) => {
    const requests = await prisma.booking.findMany({
      // Only requests that can still be answered (answer deadline not passed yet).
      where: {
        status: 'PENDING',
        startsAt: { gt: new Date(Date.now() + REQUEST_ANSWER_HOURS_BEFORE * HOUR_MS) },
        pitch: { venue: venuesWhere(req.user) },
      },
      include: { player: playerSelect, pitch: { include: { venue: true } } },
      orderBy: { startsAt: 'asc' },
    });
    res.json({ requests: requests.map((b) => manageView(b, b.pitch, b.pitch.venue)) });
  }),
);

// Loads a booking only if it is at one of THIS owner's venues (ownership is in the query).
// Another owner's booking → 404, so we don't reveal that it exists.
async function findOwnersBooking(bookingId, owner) {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, pitch: { venue: { ownerId: owner.id } } },
    include: { player: true, pitch: { include: { venue: true } } },
  });
  if (!booking) throw new HttpError(404, 'Booking not found.');
  if (booking.status !== 'PENDING') throw new HttpError(409, 'This request was already answered.');
  if (requestAnswerDeadline(booking.startsAt) <= new Date()) {
    throw new HttpError(422, 'Too late: requests must be answered by 1 hour before the start. It was declined automatically.');
  }
  return booking;
}

// Changes a booking only if it is STILL pending. If the owner clicks twice, or
// approve and decline arrive at the same moment, only the first one counts.
async function answerRequest(bookingId, data) {
  const { count } = await prisma.booking.updateMany({ where: { id: bookingId, status: 'PENDING' }, data });
  if (count === 0) throw new HttpError(409, 'This request was already answered.');
  return prisma.booking.findUnique({
    where: { id: bookingId },
    include: { player: playerSelect, pitch: { include: { venue: true } } },
  });
}

// POST /api/manage/bookings/:bookingId/approve   (owners only)
router.post(
  '/bookings/:bookingId/approve',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const id = v.requireId(req.params.bookingId, 'Booking');
    const request = await findOwnersBooking(id, req.user);

    const booking = await answerRequest(id, { status: 'CONFIRMED' });

    await emailRequestAnswer(request, 'approved', `Good news! ${request.pitch.venue.name} approved your booking. See you on the pitch! ⚽`);
    res.json({ booking: manageView(booking, booking.pitch, booking.pitch.venue) });
  }),
);

// POST /api/manage/bookings/:bookingId/decline  { reason? }   (owners only)
router.post(
  '/bookings/:bookingId/decline',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const id = v.requireId(req.params.bookingId, 'Booking');
    const body = req.body || {};
    // The reason is optional; if given, it is shown to the player.
    const hasReason = typeof body.reason === 'string' && body.reason.trim() !== '';
    const reason = hasReason ? v.requireText(body.reason, 'Reason', { max: 200 }) : null;
    const request = await findOwnersBooking(id, req.user);

    // Declining frees the slot at once (activeSlot = empty) and gives the player NO strike.
    const booking = await answerRequest(id, {
      status: 'CANCELLED',
      activeSlot: null,
      cancelledAt: new Date(),
      cancelledById: req.user.id,
      cancelReason: reason,
    });

    await emailRequestAnswer(
      request,
      'declined',
      `${request.pitch.venue.name} could not accept your booking request.` +
        (reason ? `\nReason: ${reason}` : '') +
        '\n\nThe slot is free again. You can pick another time on FushaGo.',
    );
    res.json({ booking: manageView(booking, booking.pitch, booking.pitch.venue) });
  }),
);

// POST /api/manage/bookings/:bookingId/cancel  { reason }   (owners only, flow 2 step 5)
// The owner must cancel (e.g. broken lights). The reason is required and sent to
// the player at once. The player gets NO strike. The slot is free again.
router.post(
  '/bookings/:bookingId/cancel',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const id = v.requireId(req.params.bookingId, 'Booking');
    const reason = v.requireText((req.body || {}).reason, 'Reason', { min: 3, max: 200 });

    // Only bookings at THIS owner's venues (ownership is in the query); others → 404.
    const booking = await prisma.booking.findFirst({
      where: { id, pitch: { venue: { ownerId: req.user.id } } },
      include: { player: true, pitch: { include: { venue: true } } },
    });
    if (!booking) throw new HttpError(404, 'Booking not found.');
    if (booking.status === 'PENDING') throw new HttpError(409, 'This is a request: use Decline instead.');
    if (booking.status !== 'CONFIRMED') throw new HttpError(409, 'This booking is already cancelled or finished.');
    if (booking.startsAt <= new Date()) throw new HttpError(422, 'This game has already started, so it can no longer be cancelled.');

    // Only if it is STILL confirmed (e.g. the player didn't cancel a second ago).
    const { count } = await prisma.booking.updateMany({
      where: { id, status: 'CONFIRMED' },
      data: { status: 'CANCELLED', activeSlot: null, cancelledAt: new Date(), cancelledById: req.user.id, cancelReason: reason },
    });
    if (count === 0) throw new HttpError(409, 'This booking is already cancelled or finished.');

    if (booking.player) await emailPlayerOwnerCancelled(booking, reason); // walk-ins have no email
    const updated = await prisma.booking.findUnique({
      where: { id },
      include: { player: playerSelect, pitch: { include: { venue: true } } },
    });
    res.json({ booking: manageView(updated, updated.pitch, updated.pitch.venue) });
  }),
);

// ---------- Played / No-show (flow 3, step 7 and rule 6) ----------
// Only the OWNER or STAFF of the venue (not admins, not players), from the start of the
// slot until 24 hours after it. A no-show gives the player 1 strike.
async function markGame(req, status) {
  const id = v.requireId(req.params.bookingId, 'Booking');
  // venuesWhere(): owners → own venues, staff → the venue they work at. Others → 404.
  const booking = await prisma.booking.findFirst({
    where: { id, pitch: { venue: venuesWhere(req.user) } },
    include: { player: true, pitch: { include: { venue: true } } },
  });
  if (!booking) throw new HttpError(404, 'Booking not found.');
  if (booking.status !== 'CONFIRMED') throw new HttpError(409, 'Only confirmed games can be marked (once).');
  const windowError = markWindowError(booking);
  if (windowError) throw new HttpError(422, windowError);

  await prisma.$transaction(async (tx) => {
    // Only if it is STILL confirmed: two people tapping at once can't give 2 strikes.
    const { count } = await tx.booking.updateMany({ where: { id, status: 'CONFIRMED' }, data: { status } });
    if (count === 0) throw new HttpError(409, 'Only confirmed games can be marked (once).');
    if (status === 'NO_SHOW' && booking.playerId) {
      await tx.strike.create({ data: { playerId: booking.playerId, bookingId: id, reason: 'NO_SHOW', points: NO_SHOW_POINTS } });
    }
  });

  if (status === 'NO_SHOW' && booking.player) {
    const when = booking.startsAt.toLocaleString('en-GB', {
      timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
    });
    await sendEmail({
      to: booking.player.email,
      subject: `FushaGo: marked as no-show (${when})`,
      text:
        `Hi ${booking.player.name},\n\n${booking.pitch.venue.name} marked your booking on ${when} as a no-show.\n` +
        'This counts as 1 strike. With 2 strikes within 60 days, venues must approve your next bookings.\n' +
        `If this is a mistake, call the venue: ${booking.pitch.venue.phone}`,
    });
  }

  const updated = await prisma.booking.findUnique({
    where: { id },
    include: { player: playerSelect, pitch: { include: { venue: true } } },
  });
  return manageView(updated, updated.pitch, updated.pitch.venue);
}

// POST /api/manage/bookings/:bookingId/played
router.post(
  '/bookings/:bookingId/played',
  requireRole('OWNER', 'STAFF'),
  asyncHandler(async (req, res) => res.json({ booking: await markGame(req, 'PLAYED') })),
);

// POST /api/manage/bookings/:bookingId/no-show
router.post(
  '/bookings/:bookingId/no-show',
  requireRole('OWNER', 'STAFF'),
  asyncHandler(async (req, res) => res.json({ booking: await markGame(req, 'NO_SHOW') })),
);

module.exports = router;
