// Tells a player the answer to their booking request (rule 7):
// approved, declined by the owner, or declined because nobody answered in time.
const config = require('../config');
const { TIME_ZONE } = require('./time');
const { sendEmail } = require('./mailer');

// `booking` must include `player` and `pitch.venue`.
async function emailRequestAnswer(booking, answer, message) {
  if (!booking.player) return; // walk-in bookings have no player account
  const when = booking.startsAt.toLocaleString('en-GB', {
    timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
  await sendEmail({
    to: booking.player.email,
    subject: `FushaGo: booking request ${answer} (${when})`,
    text:
      `Hi ${booking.player.name},\n\n${message}\n\n` +
      `Venue: ${booking.pitch.venue.name}, ${booking.pitch.venue.address}\nPitch: ${booking.pitch.name}\nWhen:  ${when}\n\n` +
      `See your booking: ${config.frontendUrl}/bookings/${booking.id}`,
  });
}

module.exports = { emailRequestAnswer };
