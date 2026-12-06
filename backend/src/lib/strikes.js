// Rule 7: does this user need the venue's approval for new bookings?
// (2 or more strike points in the last 60 days.)
// Used when booking (routes/bookings.js) and when showing slots (routes/venues.js),
// so both always agree.
const prisma = require('../db');
const { DAY_MS } = require('./time');
const { needsApproval, STRIKE_WINDOW_DAYS } = require('./rules');

async function playerNeedsApproval(user, now = new Date()) {
  if (!user || user.role !== 'PLAYER') return false; // visitors and staff accounts can't book anyway
  const strikes = await prisma.strike.findMany({
    where: { playerId: user.id, createdAt: { gte: new Date(now.getTime() - STRIKE_WINDOW_DAYS * DAY_MS) } },
  });
  return needsApproval(strikes, now);
}

module.exports = { playerNeedsApproval };
