// AI feature for players: "Describe your game" (docs/integrations.md).
// Only PLAYER accounts get here (see app.js), because every question costs money.
const express = require('express');
const rateLimit = require('express-rate-limit');
const prisma = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/errors');
const { bookableVenueWhere } = require('../lib/rules');
const { playerNeedsApproval } = require('../lib/strikes');
const { readWishes, findFreeSlots } = require('../lib/game-wishes');
const v = require('../lib/validate');

const router = express.Router();

// At most 20 questions per hour for each player, so nobody can run up the bill.
const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: config.ai.questionsPerHour,
  keyGenerator: (req) => `player-${req.user.id}`,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'That was a lot of questions! Try again in an hour, or pick a city and a date below.' },
});

// POST /api/ai/find-game  { text: "indoor tomorrow evening in Prishtina" }
// → { understood: { city, dateFrom, … }, suggestions: [{ startsAt, priceCents, pitch, venue }] }
router.post(
  '/find-game',
  aiLimiter,
  asyncHandler(async (req, res) => {
    const text = v.requireText((req.body || {}).text, 'Your message', { min: 3, max: 300 });
    const venues = await prisma.venue.findMany({ where: bookableVenueWhere(), select: { city: true }, distinct: ['city'] });
    const cities = venues.map((venue) => venue.city).sort();

    let wishes;
    try {
      wishes = await readWishes(text, cities);
    } catch (error) {
      // Slow, down, no key, no credit …: the player gets a clear answer and can search as usual.
      if (!config.isTest) console.error(`🤖 The AI did not answer: ${error.message}`);
      throw new HttpError(503, 'Our AI helper is on the bench right now. Pick a city and a date below, that always works.');
    }

    if (!wishes.isAboutPlaying) {
      throw new HttpError(422, 'Tell me when and where you want to play, for example: "tomorrow evening in Prishtinë".');
    }
    if (wishes.cityNotListed) {
      throw new HttpError(422, `We're not in that city yet. You can play in: ${cities.join(', ')}.`);
    }

    const needsApproval = await playerNeedsApproval(req.user); // rule 7
    const suggestions = await findFreeSlots(wishes, { needsApproval });
    const { city, dateFrom, dateTo, fromHour, untilHour, surface, maxPriceCents } = wishes;
    res.json({ understood: { city, dateFrom, dateTo, fromHour, untilHour, surface, maxPriceCents }, suggestions });
  }),
);

module.exports = router;
