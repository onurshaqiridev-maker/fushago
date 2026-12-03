// Public pages for visitors (no login needed): browse venues and free slots.
// Flow 1, steps 2-3 in docs/rules-and-flows.md.
const express = require('express');
const prisma = require('../db');
const { VISIBLE_VENUE, bookableDates, slotsForVenue } = require('../slots');

const router = express.Router();

// Express 4 does not catch errors in async functions by itself.
// safe(...) passes them on, so the server answers "500" instead of hanging.
const safe = (handler) => (req, res, next) => handler(req, res).catch(next);

// GET /api/search-options → the cities and dates a player can choose from.
router.get('/search-options', safe(async (req, res) => {
  const venues = await prisma.venue.findMany({ where: VISIBLE_VENUE, select: { city: true } });
  const cities = [...new Set(venues.map((v) => v.city))].sort();
  res.json({ cities, dates: bookableDates() });
}));

// GET /api/venues?city=Prishtinë&date=2026-12-03 → venues in that city with their free slots count.
router.get('/venues', safe(async (req, res) => {
  const { city, date } = req.query;
  if (!bookableDates().includes(date)) {
    return res.status(400).json({ error: 'Choose a date from today up to 14 days ahead.' });
  }

  const venues = await prisma.venue.findMany({
    where: { ...VISIBLE_VENUE, ...(city ? { city } : {}) },
    include: { pitches: true, openingHours: true },
    orderBy: { name: 'asc' },
  });

  const results = [];
  for (const venue of venues) {
    const day = await slotsForVenue(venue, date);
    const allSlots = day.pitches.flatMap((p) => p.slots);
    const prices = day.pitches.map((p) => p.priceCents);
    results.push({
      id: venue.id,
      name: venue.name,
      city: venue.city,
      address: venue.address,
      pitchCount: day.pitches.length,
      openHour: day.openHour,
      closeHour: day.closeHour,
      freeSlots: allSlots.filter((s) => s.status === 'free').length,
      fromPriceCents: prices.length ? Math.min(...prices) : null,
    });
  }

  // Venues with the most free slots first
  results.sort((a, b) => b.freeSlots - a.freeSlots);
  res.json(results);
}));

// GET /api/venues/5?date=2026-12-03 → one venue with every pitch and its slots for that date.
router.get('/venues/:id', safe(async (req, res) => {
  const { date } = req.query;
  if (!bookableDates().includes(date)) {
    return res.status(400).json({ error: 'Choose a date from today up to 14 days ahead.' });
  }

  const venue = await prisma.venue.findFirst({
    where: { ...VISIBLE_VENUE, id: Number(req.params.id) || 0 },
    include: { pitches: { orderBy: { name: 'asc' } }, openingHours: true },
  });
  if (!venue) return res.status(404).json({ error: 'Venue not found.' });

  const day = await slotsForVenue(venue, date);
  res.json({
    id: venue.id,
    name: venue.name,
    city: venue.city,
    address: venue.address,
    phone: venue.phone,
    description: venue.description,
    date,
    openHour: day.openHour,
    closeHour: day.closeHour,
    pitches: day.pitches.map((p) => ({
      id: p.id,
      name: p.name,
      surface: p.surface,
      playersPerSide: p.playersPerSide,
      slots: p.slots,
    })),
  });
}));

module.exports = router;
