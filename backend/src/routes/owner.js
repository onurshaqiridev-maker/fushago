// Venue owners set up their venue (flow 3, steps 1–4) and block slots (rule 10).
// Only users with the OWNER role get here (see app.js). Every query includes
// "ownerId = me", so an owner can never see or change another owner's venue.
const express = require('express');
const prisma = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { localToUtc, localParts, addDays } = require('../lib/time');
const { ACTIVE_STATUSES } = require('../lib/rules');
const { generateRecurringBookings } = require('../lib/recurring');
const { savePhoto, deletePhoto, photoView } = require('../lib/photo-storage');
const v = require('../lib/validate');

const router = express.Router();

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const MAX_PHOTOS = 4;

// Everything the owner's venue page shows.
const venueInclude = {
  photos: { orderBy: { id: 'asc' } },
  openingHours: { orderBy: { dayOfWeek: 'asc' } },
  pitches: {
    orderBy: { id: 'asc' },
    include: {
      recurring: { where: { isActive: true }, orderBy: [{ dayOfWeek: 'asc' }, { startHour: 'asc' }] },
      blocks: { orderBy: { startsAt: 'asc' } },
    },
  },
};

// Loads one of MY venues (ownership is in the query). Someone else's → 404.
async function findMyVenue(venueId, owner, include = venueInclude) {
  const venue = await prisma.venue.findFirst({ where: { id: venueId, ownerId: owner.id }, include });
  if (!venue) throw new HttpError(404, 'Venue not found.');
  return venue;
}

// Loads one pitch of MY venues. Someone else's → 404.
async function findMyPitch(pitchId, owner) {
  const pitch = await prisma.pitch.findFirst({
    where: { id: pitchId, venue: { ownerId: owner.id } },
    include: { venue: { include: { openingHours: true } } },
  });
  if (!pitch) throw new HttpError(404, 'Pitch not found.');
  return pitch;
}

// Only show upcoming blocks (past ones are history).
function venueView(venue) {
  const now = new Date();
  return {
    ...venue,
    photos: venue.photos.map(photoView),
    pitches: venue.pitches.map((p) => ({ ...p, blocks: p.blocks.filter((b) => b.endsAt > now) })),
  };
}

// ---------- Venue details (flow 3, step 1) ----------

function venueDetails(body) {
  return {
    name: v.requireText(body.name, 'Venue name', { min: 2, max: 80 }),
    city: v.requireText(body.city, 'City', { min: 2, max: 60 }),
    address: v.requireText(body.address, 'Address', { min: 3, max: 150 }),
    phone: v.requirePhone(body.phone),
    description: v.optionalText(body.description, 'Description', { max: 500 }),
  };
}

// GET /api/owner/venues  → my venues
router.get(
  '/venues',
  asyncHandler(async (req, res) => {
    const venues = await prisma.venue.findMany({
      where: { ownerId: req.user.id },
      include: venueInclude,
      orderBy: { createdAt: 'asc' },
    });
    res.json({ venues: venues.map(venueView) });
  }),
);

// POST /api/owner/venues  { name, city, address, phone, description? }
// A new venue is PENDING: players can't see it until an admin approves it (flow 3, step 5).
router.post(
  '/venues',
  asyncHandler(async (req, res) => {
    const venue = await prisma.venue.create({
      data: { ...venueDetails(req.body || {}), ownerId: req.user.id, status: 'PENDING' },
      include: venueInclude,
    });
    res.status(201).json({ venue: venueView(venue) });
  }),
);

// GET /api/owner/venues/:venueId
router.get(
  '/venues/:venueId',
  asyncHandler(async (req, res) => {
    const venue = await findMyVenue(v.requireId(req.params.venueId, 'Venue'), req.user);
    res.json({ venue: venueView(venue) });
  }),
);

// PUT /api/owner/venues/:venueId  { name, city, address, phone, description? }
router.put(
  '/venues/:venueId',
  asyncHandler(async (req, res) => {
    const venue = await findMyVenue(v.requireId(req.params.venueId, 'Venue'), req.user, {});
    const updated = await prisma.venue.update({
      where: { id: venue.id },
      data: venueDetails(req.body || {}),
      include: venueInclude,
    });
    res.json({ venue: venueView(updated) });
  }),
);

// ---------- Photos (flow 3, step 1) ----------

// POST /api/owner/venues/:venueId/photos  { image: "data:image/webp;base64,…" }
// The first photo is the cover that players see in the list. At most 4 per venue.
router.post(
  '/venues/:venueId/photos',
  asyncHandler(async (req, res) => {
    const venue = await findMyVenue(v.requireId(req.params.venueId, 'Venue'), req.user, { photos: true });
    if (venue.photos.length >= MAX_PHOTOS) throw new HttpError(422, `A venue can have ${MAX_PHOTOS} photos. Delete one first.`);
    const fileName = await savePhoto((req.body || {}).image);
    const photo = await prisma.venuePhoto.create({ data: { venueId: venue.id, fileName } });
    res.status(201).json({ photo: photoView(photo) });
  }),
);

// DELETE /api/owner/photos/:photoId
router.delete(
  '/photos/:photoId',
  asyncHandler(async (req, res) => {
    const id = v.requireId(req.params.photoId, 'Photo');
    const photo = await prisma.venuePhoto.findFirst({ where: { id, venue: { ownerId: req.user.id } } });
    if (!photo) throw new HttpError(404, 'Photo not found.');
    await prisma.venuePhoto.delete({ where: { id } });
    await deletePhoto(photo.fileName);
    res.status(204).end();
  }),
);

// ---------- Opening hours (flow 3, step 2) ----------

// PUT /api/owner/venues/:venueId/hours  { days: [{ dayOfWeek, openHour, closeHour }, ...] }
// The list replaces all opening hours. A day that is missing = closed that day.
router.put(
  '/venues/:venueId/hours',
  asyncHandler(async (req, res) => {
    const venue = await findMyVenue(v.requireId(req.params.venueId, 'Venue'), req.user, {});
    const days = (req.body || {}).days;
    if (!Array.isArray(days) || days.length > 7) throw new HttpError(400, 'Send the opening hours as a list of days.');

    const seen = new Set();
    const rows = days.map((day) => {
      const dayOfWeek = v.requireInt(day?.dayOfWeek, 'Day', { min: 0, max: 6 });
      if (seen.has(dayOfWeek)) throw new HttpError(400, `${DAYS[dayOfWeek]} is in the list twice.`);
      seen.add(dayOfWeek);
      const openHour = v.requireInt(day.openHour, 'Opening hour', { min: 0, max: 23 });
      const closeHour = v.requireInt(day.closeHour, 'Closing hour', { min: 1, max: 24 });
      if (closeHour <= openHour) throw new HttpError(400, `${DAYS[dayOfWeek]}: closing must be after opening.`);
      return { venueId: venue.id, dayOfWeek, openHour, closeHour };
    });

    // Delete + add together, so the venue is never left half-saved.
    await prisma.$transaction([
      prisma.openingHours.deleteMany({ where: { venueId: venue.id } }),
      prisma.openingHours.createMany({ data: rows }),
    ]);
    res.json({ venue: venueView(await findMyVenue(venue.id, req.user)) });
  }),
);

// ---------- Pitches and prices (flow 3, steps 2–3, rule 9) ----------

// Checks pitch details. Money comes in euro cents (whole numbers).
function pitchDetails(body) {
  const hasPeak = body.peakPriceCents !== undefined && body.peakPriceCents !== null && body.peakPriceCents !== '';
  if (!['INDOOR', 'OUTDOOR'].includes(body.surface)) throw new HttpError(400, 'Choose indoor or outdoor.');
  return {
    name: v.requireText(body.name, 'Pitch name', { min: 1, max: 40 }),
    surface: body.surface,
    playersPerSide: v.requireInt(body.playersPerSide, 'Players per side', { min: 3, max: 11 }),
    priceCents: v.requireInt(body.priceCents, 'Price', { min: 100, max: 100000 }),
    // Evening "peak" price: both the price and the hour, or neither.
    peakPriceCents: hasPeak ? v.requireInt(body.peakPriceCents, 'Evening price', { min: 100, max: 100000 }) : null,
    peakFromHour: hasPeak ? v.requireInt(body.peakFromHour, 'Evening price from', { min: 1, max: 23 }) : null,
  };
}

// POST /api/owner/venues/:venueId/pitches  { name, surface, playersPerSide, priceCents, peakPriceCents?, peakFromHour? }
router.post(
  '/venues/:venueId/pitches',
  asyncHandler(async (req, res) => {
    const venue = await findMyVenue(v.requireId(req.params.venueId, 'Venue'), req.user, {});
    const pitch = await prisma.pitch.create({ data: { ...pitchDetails(req.body || {}), venueId: venue.id } });
    res.status(201).json({ pitch });
  }),
);

// PUT /api/owner/pitches/:pitchId  { ...same as above, isActive }
// Rule 9: a new price only affects NEW bookings (bookings keep the price they were made with).
router.put(
  '/pitches/:pitchId',
  asyncHandler(async (req, res) => {
    const pitch = await findMyPitch(v.requireId(req.params.pitchId, 'Pitch'), req.user);
    const body = req.body || {};
    const updated = await prisma.pitch.update({
      where: { id: pitch.id },
      data: { ...pitchDetails(body), isActive: body.isActive !== false },
    });
    res.json({ pitch: updated });
  }),
);

// ---------- Weekly bookings (flow 3, step 4) ----------

// POST /api/owner/pitches/:pitchId/recurring  { teamName, dayOfWeek, startHour, startDate, endDate? }
router.post(
  '/pitches/:pitchId/recurring',
  asyncHandler(async (req, res) => {
    const pitch = await findMyPitch(v.requireId(req.params.pitchId, 'Pitch'), req.user);
    const body = req.body || {};
    const teamName = v.requireText(body.teamName, 'Team name', { min: 2, max: 60 });
    const dayOfWeek = v.requireInt(body.dayOfWeek, 'Day', { min: 0, max: 6 });
    const startHour = v.requireInt(body.startHour, 'Start time', { min: 0, max: 23 });
    const startDate = v.requireDate(body.startDate, 'Start date');
    const endDate = body.endDate ? v.requireDate(body.endDate, 'End date') : null;
    if (endDate && endDate < startDate) throw new HttpError(400, 'The end date must be after the start date.');

    // Rule 1: the hour must be inside the opening hours of that day.
    const hours = pitch.venue.openingHours.find((h) => h.dayOfWeek === dayOfWeek);
    if (!hours || startHour < hours.openHour || startHour >= hours.closeHour) {
      throw new HttpError(422, `The venue is closed on ${DAYS[dayOfWeek]} at ${startHour}:00. Check the opening hours.`);
    }

    const recurring = await prisma.recurringBooking.create({
      data: {
        pitchId: pitch.id,
        teamName,
        dayOfWeek,
        startHour,
        startDate: localToUtc(startDate, 0),
        endDate: endDate ? localToUtc(endDate, 0) : null,
      },
    });
    // Make the bookings for the next 14 days now, and say which weeks were already taken.
    const { created, skipped } = await generateRecurringBookings({ recurringId: recurring.id });
    res.status(201).json({ recurring, created, skipped });
  }),
);

// DELETE /api/owner/recurring/:recurringId  → stops the weekly booking and frees its future slots
router.delete(
  '/recurring/:recurringId',
  asyncHandler(async (req, res) => {
    const id = v.requireId(req.params.recurringId, 'Weekly booking');
    const recurring = await prisma.recurringBooking.findFirst({
      where: { id, isActive: true, pitch: { venue: { ownerId: req.user.id } } },
    });
    if (!recurring) throw new HttpError(404, 'Weekly booking not found.');

    const now = new Date();
    await prisma.$transaction([
      prisma.recurringBooking.update({ where: { id }, data: { isActive: false, endDate: now } }),
      prisma.booking.updateMany({
        where: { recurringId: id, status: { in: ACTIVE_STATUSES }, startsAt: { gt: now } },
        data: { status: 'CANCELLED', activeSlot: null, cancelledAt: now, cancelledById: req.user.id, cancelReason: 'Weekly booking stopped.' },
      }),
    ]);
    res.status(204).end();
  }),
);

// ---------- Blocking slots (rule 10) ----------

// POST /api/owner/pitches/:pitchId/blocks  { date, fromHour, toHour, reason }
// Example: { date: "2026-12-20", fromHour: 18, toHour: 22, reason: "Tournament" }
router.post(
  '/pitches/:pitchId/blocks',
  asyncHandler(async (req, res) => {
    const pitch = await findMyPitch(v.requireId(req.params.pitchId, 'Pitch'), req.user);
    const body = req.body || {};
    const date = v.requireDate(body.date, 'Date');
    const fromHour = v.requireInt(body.fromHour, 'From', { min: 0, max: 23 });
    const toHour = v.requireInt(body.toHour, 'Until', { min: 1, max: 24 });
    if (toHour <= fromHour) throw new HttpError(400, '"Until" must be after "From".');
    const reason = v.requireText(body.reason, 'Reason', { min: 2, max: 100 });

    const startsAt = localToUtc(date, fromHour);
    const endsAt = toHour === 24 ? localToUtc(addDays(date, 1), 0) : localToUtc(date, toHour);
    if (endsAt <= new Date()) throw new HttpError(422, 'That time is already over.');

    // Rule 10: a slot that has a booking can't be blocked. Cancel that booking first.
    const booked = await prisma.booking.findFirst({
      where: { pitchId: pitch.id, status: { in: ACTIVE_STATUSES }, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
    });
    if (booked) {
      const at = localParts(booked.startsAt);
      throw new HttpError(409, `There is a booking at ${String(at.hour).padStart(2, '0')}:00. Cancel it first (with a reason), then block.`);
    }

    const block = await prisma.slotBlock.create({ data: { pitchId: pitch.id, startsAt, endsAt, reason } });
    res.status(201).json({ block });
  }),
);

// DELETE /api/owner/blocks/:blockId  → opens the slots again
router.delete(
  '/blocks/:blockId',
  asyncHandler(async (req, res) => {
    const id = v.requireId(req.params.blockId, 'Block');
    const { count } = await prisma.slotBlock.deleteMany({ where: { id, pitch: { venue: { ownerId: req.user.id } } } });
    if (count === 0) throw new HttpError(404, 'Block not found.');
    res.status(204).end();
  }),
);

module.exports = router;
