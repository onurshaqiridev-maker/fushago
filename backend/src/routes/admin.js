// Admin → Settings: the Claude API key for AI features.
// Admin → Venues: approve new venues (flow 3, step 5) or suspend them.
// Only ADMIN accounts get here (app.js puts requireRole('ADMIN') in front).
// The full key is never sent back to the browser, only a short preview.
const express = require('express');
const prisma = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/errors');
const { sendEmail } = require('../lib/mailer');
const { trialEnd } = require('../lib/rules');
const v = require('../lib/validate');

const router = express.Router();
const CLAUDE_KEY = 'ANTHROPIC_API_KEY';

// 'sk-ant-api03-abcdef...wxyz' → 'sk-ant-…wxyz'
function hideKey(key) {
  return `${key.slice(0, 7)}…${key.slice(-4)}`;
}

function keyInfo(saved) {
  return saved ? { isSet: true, preview: hideKey(saved.value), updatedAt: saved.updatedAt } : { isSet: false };
}

// GET /api/admin/settings → { claudeKey: { isSet, preview, updatedAt } }
router.get('/settings', asyncHandler(async (req, res) => {
  const saved = await prisma.setting.findUnique({ where: { key: CLAUDE_KEY } });
  res.json({ claudeKey: keyInfo(saved) });
}));

// PUT /api/admin/settings/claude-key  { "apiKey": "sk-ant-..." }
router.put('/settings/claude-key', asyncHandler(async (req, res) => {
  const apiKey = typeof req.body.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!apiKey.startsWith('sk-ant-') || apiKey.length < 20 || apiKey.length > 300 || /\s/.test(apiKey)) {
    throw new HttpError(400, 'This doesn’t look like a Claude API key. It should start with "sk-ant-".');
  }
  const saved = await prisma.setting.upsert({
    where: { key: CLAUDE_KEY },
    update: { value: apiKey },
    create: { key: CLAUDE_KEY, value: apiKey },
  });
  res.json({ claudeKey: keyInfo(saved) });
}));

// ---------- Venues (flow 3, step 5) ----------

const STATUSES = ['PENDING', 'APPROVED', 'SUSPENDED'];

// What the admin sees about a venue.
function adminVenueView(venue) {
  return {
    id: venue.id,
    name: venue.name,
    city: venue.city,
    address: venue.address,
    phone: venue.phone,
    description: venue.description,
    status: venue.status,
    subscriptionStatus: venue.subscriptionStatus,
    trialEndsAt: venue.trialEndsAt,
    createdAt: venue.createdAt,
    owner: { name: venue.owner.name, email: venue.owner.email, phone: venue.owner.phone },
    pitchCount: venue.pitches.length,
    hasOpeningHours: venue.openingHours.length > 0,
  };
}

const adminVenueInclude = {
  owner: { select: { name: true, email: true, phone: true } },
  pitches: { select: { id: true } },
  openingHours: { select: { id: true } },
};

// GET /api/admin/venues?status=PENDING   (no status → all)
router.get('/venues', asyncHandler(async (req, res) => {
  const status = req.query.status;
  if (status !== undefined && !STATUSES.includes(status)) throw new HttpError(400, 'Unknown status.');
  const venues = await prisma.venue.findMany({
    where: status ? { status } : {},
    include: adminVenueInclude,
    orderBy: { createdAt: 'asc' },
  });
  res.json({ venues: venues.map(adminVenueView) });
}));

// POST /api/admin/venues/:venueId/approve
// The venue becomes visible to players. The FIRST approval starts the 3-month free trial.
router.post('/venues/:venueId/approve', asyncHandler(async (req, res) => {
  const id = v.requireId(req.params.venueId, 'Venue');
  const venue = await prisma.venue.findUnique({ where: { id }, include: { ...adminVenueInclude, pitches: true, openingHours: true } });
  if (!venue) throw new HttpError(404, 'Venue not found.');
  if (venue.status === 'APPROVED') throw new HttpError(409, 'This venue is already approved.');
  if (venue.pitches.length === 0 || venue.openingHours.length === 0) {
    throw new HttpError(422, 'The owner must add at least one pitch and the opening hours first.');
  }

  const firstApproval = venue.trialEndsAt === null;
  const updated = await prisma.venue.update({
    where: { id },
    data: firstApproval
      ? { status: 'APPROVED', subscriptionStatus: 'TRIAL', trialEndsAt: trialEnd(new Date()) }
      : { status: 'APPROVED' }, // approved again after a suspension: the trial does not restart
    include: adminVenueInclude,
  });

  await sendEmail({
    to: venue.owner.email,
    subject: `FushaGo: ${venue.name} is approved 🎉`,
    text:
      `Hi ${venue.owner.name},\n\n${venue.name} is now visible to players on FushaGo.\n` +
      (firstApproval ? `Your free trial runs until ${updated.trialEndsAt.toISOString().slice(0, 10)}.\n` : '') +
      `\nSee your bookings: ${config.frontendUrl}/manage/bookings`,
  });
  res.json({ venue: adminVenueView(updated) });
}));

// POST /api/admin/venues/:venueId/suspend → hidden from players; existing bookings stay.
router.post('/venues/:venueId/suspend', asyncHandler(async (req, res) => {
  const id = v.requireId(req.params.venueId, 'Venue');
  const { count } = await prisma.venue.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'SUSPENDED' } });
  if (count === 0) throw new HttpError(409, 'Only approved venues can be suspended.');
  const venue = await prisma.venue.findUnique({ where: { id }, include: adminVenueInclude });
  res.json({ venue: adminVenueView(venue) });
}));

module.exports = router;
