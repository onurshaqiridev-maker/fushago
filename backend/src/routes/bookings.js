// Player bookings (flow 1, steps 5–8). Only users with the PLAYER role get here
// (see app.js). Every query is limited to the signed-in player's own bookings.
const express = require('express');
const prisma = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/errors');
const { HOUR_MS, DAY_MS, TIME_ZONE, localParts } = require('../lib/time');
const { oneAtATime } = require('../lib/queue');
const { sendEmail } = require('../lib/mailer');
const { bookingInclude, bookingView } = require('../lib/booking-view');
const rules = require('../lib/rules');
const v = require('../lib/validate');

const router = express.Router();

// POST /api/bookings  { pitchId, startsAt }
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    const pitchId = v.requireId(body.pitchId, 'Pitch');
    const startsAt = v.requireDateTime(body.startsAt, 'Start time');
    const player = req.user;
    const now = new Date();

    // Rule 11: email must be confirmed before the first booking.
    if (!player.emailVerifiedAt) {
      throw new HttpError(403, 'Please confirm your email before booking. Check your inbox for the link.');
    }

    const pitch = await prisma.pitch.findUnique({
      where: { id: pitchId },
      // owner: so we can email them when a booking request arrives (rule 7)
      include: { venue: { include: { openingHours: true, owner: { select: { name: true, email: true } } } } },
    });
    // A pitch of a venue that is not approved is hidden, so we answer "not found".
    if (!pitch || !pitch.isActive || pitch.venue.status !== 'APPROVED') {
      throw new HttpError(404, 'Pitch not found.');
    }

    // Rule 13: subscription or free trial must be active for new bookings.
    const venueOpen = await prisma.venue.count({ where: { ...rules.bookableVenueWhere(now), id: pitch.venueId } });
    if (!venueOpen) throw new HttpError(422, 'This venue is not taking new bookings right now.');

    // Rule 1: on the hour, inside opening hours.
    const slotError = rules.slotTimeError(startsAt, pitch.venue.openingHours);
    if (slotError) throw new HttpError(422, slotError);

    // Rule 3: at least 30 minutes before, at most 14 days ahead.
    const windowError = rules.bookingWindowError(startsAt, now);
    if (windowError) throw new HttpError(422, windowError);

    const endsAt = new Date(startsAt.getTime() + HOUR_MS);

    // Rule 10: the owner blocked this time.
    const block = await prisma.slotBlock.findFirst({
      where: { pitchId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
    });
    if (block) throw new HttpError(409, 'This slot is closed by the venue. Pick another time.');

    let booking;
    try {
      // Bookings are saved one at a time (see lib/queue.js), so a double click
      // can't slip past rule 4 by counting at the same moment.
      booking = await oneAtATime(async () => {
        // Rule 4: at most 2 future bookings.
        const futureCount = await prisma.booking.count({
          where: { playerId: player.id, status: { in: rules.ACTIVE_STATUSES }, startsAt: { gt: now } },
        });
        if (futureCount >= rules.MAX_FUTURE_BOOKINGS) {
          throw new HttpError(422, 'You already have 2 upcoming bookings. You can book again after one of them.');
        }

        // Rule 7: 2 strike points in 60 days → the booking is a request (PENDING).
        const strikes = await prisma.strike.findMany({
          where: { playerId: player.id, createdAt: { gte: new Date(now.getTime() - rules.STRIKE_WINDOW_DAYS * DAY_MS) } },
        });
        const status = rules.needsApproval(strikes, now) ? 'PENDING' : 'CONFIRMED';
        if (status === 'PENDING' && rules.requestTooLate(startsAt, now)) {
          throw new HttpError(
            422,
            'Because of recent no-shows or late cancellations, the venue must approve your bookings, ' +
              'so you can book only until 2 hours before the start. Pick a later time.',
          );
        }

        // Rule 2: activeSlot is unique in the database. If this pitch and hour is
        // already booked, the database refuses and Prisma throws error code P2002.
        // Rule 9: the price is copied now, so later price changes don't affect it.
        return prisma.booking.create({
          data: {
            pitchId,
            playerId: player.id,
            createdById: player.id,
            startsAt,
            endsAt,
            priceCents: rules.priceForHour(pitch, localParts(startsAt).hour),
            status,
            activeSlot: rules.activeSlotKey(pitchId, startsAt),
          },
          include: bookingInclude,
        });
      });
    } catch (error) {
      if (error.code === 'P2002') throw new HttpError(409, 'Just taken, pick another time.');
      throw error;
    }

    await sendBookingEmail(player, booking);
    if (booking.status === 'PENDING') await sendRequestEmailToOwner(pitch.venue.owner, player, booking);
    res.status(201).json({ booking: bookingView(booking) });
  }),
);

// GET /api/bookings/mine  → the signed-in player's bookings, newest first
router.get(
  '/mine',
  asyncHandler(async (req, res) => {
    const bookings = await prisma.booking.findMany({
      where: { playerId: req.user.id },
      include: bookingInclude,
      orderBy: { startsAt: 'desc' },
    });
    res.json({ bookings: bookings.map(bookingView) });
  }),
);

// GET /api/bookings/:bookingId  → one booking, only if it is the player's own
router.get(
  '/:bookingId',
  asyncHandler(async (req, res) => {
    const id = v.requireId(req.params.bookingId, 'Booking');
    // The playerId check is part of the query, so another player's booking is never loaded.
    const booking = await prisma.booking.findFirst({
      where: { id, playerId: req.user.id },
      include: bookingInclude,
    });
    if (!booking) throw new HttpError(404, 'Booking not found.');
    res.json({ booking: bookingView(booking) });
  }),
);

// Flow 1, step 7: confirmation email.
async function sendBookingEmail(player, booking) {
  const when = booking.startsAt.toLocaleString('en-GB', {
    timeZone: TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
  const price = (booking.priceCents / 100).toFixed(2);
  const intro =
    booking.status === 'PENDING'
      ? 'Your booking request was sent. The venue must approve it, and we will let you know.'
      : 'Your booking is confirmed. See you on the pitch! ⚽';
  await sendEmail({
    to: player.email,
    subject: `FushaGo: ${booking.pitch.venue.name}, ${when}`,
    text:
      `Hi ${player.name},\n\n${intro}\n\n` +
      `Venue: ${booking.pitch.venue.name}, ${booking.pitch.venue.address}\n` +
      `Pitch: ${booking.pitch.name}\nWhen:  ${when}\nPrice: €${price} (pay at the venue)\n\n` +
      `See your booking: ${config.frontendUrl}/bookings/${booking.id}`,
  });
}

// "Tuesday 8 December at 19:00" in local time.
function formatWhen(moment) {
  return moment.toLocaleString('en-GB', {
    timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
}

// Rule 7: tell the venue owner a request is waiting for their answer.
async function sendRequestEmailToOwner(owner, player, booking) {
  const when = formatWhen(booking.startsAt);
  await sendEmail({
    to: owner.email,
    subject: `FushaGo: new booking request – ${booking.pitch.venue.name}, ${when}`,
    text:
      `Hi ${owner.name},\n\n` +
      `${player.name} asked to book ${booking.pitch.name} at ${booking.pitch.venue.name}.\n` +
      'This player had no-shows or late cancellations recently, so you decide.\n\n' +
      `When:  ${when}\nPrice: €${(booking.priceCents / 100).toFixed(2)}\nPhone: ${player.phone}\n\n` +
      `Please answer by ${formatWhen(rules.requestAnswerDeadline(booking.startsAt))}. ` +
      'If you don\'t, the request is declined automatically.\nApprove or decline here:\n' +
      `${config.frontendUrl}/manage/bookings`,
  });
}

module.exports = router;
