// Flow 2, step 1: 3 hours before the game, the player gets a reminder email
// with two buttons: "We're coming" and "Cancel booking".
// The server checks every minute which confirmed bookings need a reminder.
const prisma = require('../db');
const { REMINDER_HOURS_BEFORE, reminderTime } = require('./rules');
const { HOUR_MS } = require('./time');
const { emailReminder } = require('./flow2-emails');

const CHECK_EVERY_MS = 60 * 1000; // once a minute

// Sends every reminder that is due. Returns how many were sent.
// `now` is an argument so tests can use a fixed clock.
async function sendDueReminders(now = new Date()) {
  const due = await prisma.booking.findMany({
    where: {
      status: 'CONFIRMED',
      reminderSentAt: null,
      playerId: { not: null }, // walk-ins have no email
      // starts in the next 3 hours (and hasn't started yet)
      startsAt: { gt: now, lte: new Date(now.getTime() + REMINDER_HOURS_BEFORE * HOUR_MS) },
    },
    include: { player: true, pitch: { include: { venue: true } } },
  });

  let sent = 0;
  for (const booking of due) {
    // Mark it first, and only if nobody else did: so a reminder is never sent twice.
    const { count } = await prisma.booking.updateMany({
      where: { id: booking.id, reminderSentAt: null },
      data: { reminderSentAt: now },
    });
    if (count === 0) continue;

    // Booked less than 3 hours before the start? They just got the confirmation
    // email, so a reminder would only be noise.
    if (booking.createdAt >= reminderTime(booking.startsAt)) continue;

    await emailReminder(booking);
    sent += 1;
  }
  return sent;
}

// Runs the check now and then every minute while the server is running.
function startRemindersTimer() {
  async function check() {
    try {
      const sent = await sendDueReminders();
      if (sent > 0) console.log(`Sent ${sent} booking reminder(s).`);
    } catch (error) {
      console.error('Could not send booking reminders:', error);
    }
  }
  check();
  return setInterval(check, CHECK_EVERY_MS);
}

module.exports = { sendDueReminders, startRemindersTimer };
