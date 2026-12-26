// Browsing venues and free slots (flow 1, steps 2–3).
// These routes are PUBLIC on purpose: the "Visitor" role in rules-and-flows.md
// may browse venues and see free slots and prices. They never show who booked.
const express = require('express');
const prisma = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');
const { todayLocal, addDays, isValidDateString } = require('../lib/time');
const { bookableVenueWhere, MAX_DAYS_AHEAD } = require('../lib/rules');
const { slotsForVenue } = require('../lib/slots');
const { playerNeedsApproval } = require('../lib/strikes');
const { photoPath, photoView } = require('../lib/photo-storage');
const v = require('../lib/validate');

const router = express.Router();

// The date must be a real date between today and 14 days ahead (rule 3).
function requireBrowseDate(value) {
  const date = value === undefined ? todayLocal() : value;
  if (!isValidDateString(date)) throw new HttpError(400, 'Date must look like 2026-12-31.');
  const today = todayLocal();
  if (date < today || date > addDays(today, MAX_DAYS_AHEAD)) {
    throw new HttpError(400, 'Pick a date between today and 14 days from now.');
  }
  return date;
}

const venueInclude = {
  pitches: { orderBy: { id: 'asc' } },
  openingHours: true,
  photos: { orderBy: { id: 'asc' } },
};

// GET /api/cities  → ["Prishtinë", "Tetovë"]
router.get(
  '/cities',
  asyncHandler(async (req, res) => {
    const venues = await prisma.venue.findMany({
      where: bookableVenueWhere(),
      select: { city: true },
      distinct: ['city'],
      orderBy: { city: 'asc' },
    });
    res.json({ cities: venues.map((v) => v.city) });
  }),
);

// GET /api/venues?city=Prishtinë&date=2026-12-10
router.get(
  '/venues',
  asyncHandler(async (req, res) => {
    const city = v.requireText(req.query.city, 'City', { max: 80 });
    const date = requireBrowseDate(req.query.date);

    const venues = await prisma.venue.findMany({
      where: { ...bookableVenueWhere(), city },
      include: venueInclude,
      orderBy: { name: 'asc' },
    });

    // Rule 7: a signed-in player who needs approval can't request slots less than 2 h ahead,
    // so those don't count as free for them. (req.user is null for visitors.)
    const needsApproval = await playerNeedsApproval(req.user);

    const result = [];
    for (const venue of venues) {
      const pitches = await slotsForVenue(venue, date, new Date(), { needsApproval });
      const freeSlots = pitches.reduce((sum, p) => sum + p.slots.filter((s) => s.state === 'free').length, 0);
      result.push({
        id: venue.id,
        name: venue.name,
        city: venue.city,
        address: venue.address,
        pitchCount: pitches.length,
        freeSlots,
        photo: venue.photos[0] ? photoView(venue.photos[0]).url : null, // the first photo is the cover
      });
    }
    res.json({ date, needsApproval, venues: result });
  }),
);

// GET /api/venues/:venueId/slots?date=2026-12-10
router.get(
  '/venues/:venueId/slots',
  asyncHandler(async (req, res) => {
    const venueId = v.requireId(req.params.venueId, 'Venue');
    const date = requireBrowseDate(req.query.date);

    // Hidden venues (not approved / subscription ended) look like they don't exist.
    const venue = await prisma.venue.findFirst({
      where: { ...bookableVenueWhere(), id: venueId },
      include: venueInclude,
    });
    if (!venue) throw new HttpError(404, 'Venue not found.');

    const needsApproval = await playerNeedsApproval(req.user);
    res.json({
      date,
      needsApproval, // true → the page explains why some slots are grey
      venue: {
        id: venue.id,
        name: venue.name,
        city: venue.city,
        address: venue.address,
        phone: venue.phone,
        description: venue.description,
        photos: venue.photos.map(photoView),
      },
      pitches: await slotsForVenue(venue, date, new Date(), { needsApproval }),
    });
  }),
);

// GET /api/photos/:fileName  → a venue photo
// A photo never changes (a new one gets a new name), so browsers may keep it for 30 days.
router.get('/photos/:fileName', (req, res, next) => {
  const file = photoPath(req.params.fileName);
  if (!file) return next(new HttpError(404, 'Photo not found.'));
  res.set('X-Content-Type-Options', 'nosniff'); // always treat it as a picture
  res.sendFile(file, { maxAge: '30d', immutable: true }, (error) => {
    if (error && !res.headersSent) next(new HttpError(404, 'Photo not found.'));
  });
});

module.exports = router;
