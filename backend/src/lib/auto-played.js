// Flow 3, step 7: if nobody marks a game "Played" or "No-show" within 24 hours
// after it ended, it counts as Played. The server checks this every minute.
const prisma = require('../db');
const { MARK_WINDOW_HOURS } = require('./rules');
const { HOUR_MS } = require('./time');

const CHECK_EVERY_MS = 60 * 1000;

async function markOldGamesPlayed(now = new Date()) {
  const { count } = await prisma.booking.updateMany({
    where: { status: 'CONFIRMED', endsAt: { lt: new Date(now.getTime() - MARK_WINDOW_HOURS * HOUR_MS) } },
    data: { status: 'PLAYED' },
  });
  return count;
}

function startAutoPlayedTimer() {
  async function check() {
    try {
      await markOldGamesPlayed();
    } catch (error) {
      console.error('Could not mark old games as played:', error);
    }
  }
  check();
  return setInterval(check, CHECK_EVERY_MS);
}

module.exports = { markOldGamesPlayed, startAutoPlayedTimer };
