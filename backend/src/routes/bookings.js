// Player bookings (flow 1, steps 5–8). Only users with the PLAYER role get here
// (see app.js). Every query is limited to the signed-in player's own bookings.
const express = require('express');
const prisma = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { HOUR_MS, localParts } = require('../lib/time');
const { oneAtATime } = require('../lib/queue');
const { playerNeedsApproval } = require('../lib/strikes');
const { bookingInclude, bookingView } = require('../lib/booking-view');
const emails = require('../lib/emails');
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
        const status = (await playerNeedsApproval(player, now)) ? 'PENDING' : 'CONFIRMED';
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

    // Flow 1, step 7: tell the player (and, for a request, also the owner).
    if (booking.status === 'PENDING') {
      await emails.emailRequestSent(player, booking);
      await emails.emailOwnerNewRequest(pitch.venue.owner, player, booking);
    } else {
      await emails.emailBookingConfirmed(player, booking);
    }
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

// Loads one of the signed-in player's OWN bookings (the playerId check is in the query).
// Someone else's booking → 404, so we don't reveal that it exists.
async function findMyBooking(req) {
  const id = v.requireId(req.params.bookingId, 'Booking');
  const booking = await prisma.booking.findFirst({
    where: { id, playerId: req.user.id },
    // venue owner: so we can tell them about a cancellation (flow 2, step 4)
    include: { player: true, pitch: { include: { venue: { include: { owner: true } } } } },
  });
  if (!booking) throw new HttpError(404, 'Booking not found.');
  return booking;
}

// POST /api/bookings/:bookingId/cancel   (flow 2, steps 2–4)
// - 6 or more hours before the start → free.
// - Less than 6 hours before → still allowed, but ½ strike (rule 5).
// - Withdrawing a request the venue has not approved yet (PENDING) never gives a strike.
// Either way the slot is free again at once, and the owner gets an email.
router.post(
  '/:bookingId/cancel',
  asyncHandler(async (req, res) => {
    const booking = await findMyBooking(req);
    const now = new Date();

    if (!rules.ACTIVE_STATUSES.includes(booking.status)) {
      throw new HttpError(409, 'This booking is already cancelled or finished.');
    }
    if (booking.startsAt <= now) {
      throw new HttpError(422, 'This game has already started, so it can no longer be cancelled.');
    }

    const late = booking.status === 'CONFIRMED' && rules.isLateCancel(booking.startsAt, now);

    // One transaction: the cancellation and the strike are saved together, or not at all.
    await prisma.$transaction(async (tx) => {
      // Only if it is STILL active: a double click can't cancel twice (or give 2 strikes).
      const { count } = await tx.booking.updateMany({
        where: { id: booking.id, status: { in: rules.ACTIVE_STATUSES } },
        data: {
          status: 'CANCELLED',
          activeSlot: null, // the slot is free again at once (rule 2)
          cancelledAt: now,
          cancelledById: req.user.id,
          cancelReason: 'Cancelled by the player.',
        },
      });
      if (count === 0) throw new HttpError(409, 'This booking is already cancelled or finished.');

      if (late) {
        await tx.strike.create({
          data: { playerId: req.user.id, bookingId: booking.id, reason: 'LATE_CANCEL', points: rules.LATE_CANCEL_POINTS },
        });
      }
    });

    await emails.emailPlayerCancelled(booking, { late });
    await emails.emailOwnerPlayerCancelled(booking, { late });

    const updated = await prisma.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
    res.json({ booking: bookingView(updated), strike: late ? rules.LATE_CANCEL_POINTS : 0 });
  }),
);

// POST /api/bookings/:bookingId/coming   (flow 2, step 1: "We're coming")
// Tells the venue the team will come. Only for confirmed games that haven't started.
router.post(
  '/:bookingId/coming',
  asyncHandler(async (req, res) => {
    const booking = await findMyBooking(req);
    if (booking.status !== 'CONFIRMED') throw new HttpError(409, 'Only confirmed bookings can be confirmed.');
    if (booking.startsAt <= new Date()) throw new HttpError(422, 'This game has already started.');

    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: { comingAt: booking.comingAt || new Date() }, // a second tap changes nothing
      include: bookingInclude,
    });
    res.json({ booking: bookingView(updated) });
  }),
);

module.exports = router;
