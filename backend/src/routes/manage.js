// Venue bookings for owners, staff and admins (flow 1, step 7: "the owner sees
// the booking in their dashboard"). Read only in this flow.
const express = require('express');
const prisma = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { todayLocal, addDays, localToUtc, isValidDateString } = require('../lib/time');

const router = express.Router();

// Which venues may this user see? The answer becomes part of the database query,
// so an owner can never load another owner's venue.
function venuesWhere(user) {
  if (user.role === 'ADMIN') return {}; // admins see everything (support)
  if (user.role === 'OWNER') return { ownerId: user.id }; // only their own venues
  if (user.role === 'STAFF') return { staff: { some: { userId: user.id } } }; // only where they work
  throw new HttpError(403, 'Your account is not allowed to do this.');
}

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
              include: { player: { select: { name: true, phone: true, email: true } } },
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
        bookings: venue.pitches.flatMap((pitch) =>
          pitch.bookings.map((b) => ({
            id: b.id,
            status: b.status,
            startsAt: b.startsAt,
            endsAt: b.endsAt,
            priceCents: b.priceCents,
            pitch: { id: pitch.id, name: pitch.name },
            // Who booked: a registered player, or a walk-in guest name.
            player: b.player || { name: b.guestName || 'Walk-in', phone: null, email: null },
          })),
        ).sort((a, b) => a.startsAt - b.startsAt),
      })),
    });
  }),
);

module.exports = router;
