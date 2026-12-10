// Emails for flow 2: the reminder, and cancellations by the player or the owner.
// In development they are printed in the back-end terminal (see mailer.js).
const config = require('../config');
const { TIME_ZONE } = require('./time');
const { sendEmail } = require('./mailer');

// "Tuesday 8 December at 19:00" in local time.
function formatWhen(moment) {
  return moment.toLocaleString('en-GB', {
    timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
}

// The lines every email shows about the booking.
// `booking` must include `pitch.venue`.
function details(booking) {
  return (
    `Venue: ${booking.pitch.venue.name}, ${booking.pitch.venue.address}\n` +
    `Pitch: ${booking.pitch.name}\nWhen:  ${formatWhen(booking.startsAt)}`
  );
}

function bookingLink(booking, answer) {
  const link = `${config.frontendUrl}/bookings/${booking.id}`;
  return answer ? `${link}?answer=${answer}` : link;
}

// Flow 2, step 1: reminder 3 hours before, with "We're coming" and "Cancel booking".
// `booking` must include `player` and `pitch.venue`.
async function emailReminder(booking) {
  await sendEmail({
    to: booking.player.email,
    subject: `FushaGo reminder: football today at ${booking.pitch.venue.name}`,
    text:
      `Hi ${booking.player.name},\n\nYour game starts in about 3 hours. ⚽\n\n${details(booking)}\n` +
      `Price: €${(booking.priceCents / 100).toFixed(2)} (pay at the venue)\n\n` +
      `✅ We're coming:   ${bookingLink(booking, 'coming')}\n` +
      `❌ Cancel booking: ${bookingLink(booking, 'cancel')}\n\n` +
      'Cancelling now counts as a late cancellation (½ strike), but it frees the pitch for others.',
  });
}

// Flow 2, step 4: the owner is told about every cancellation by a player.
// `booking` must include `player` and `pitch.venue.owner`.
async function emailOwnerPlayerCancelled(booking, { late }) {
  const owner = booking.pitch.venue.owner;
  await sendEmail({
    to: owner.email,
    subject: `FushaGo: booking cancelled – ${booking.pitch.venue.name}, ${formatWhen(booking.startsAt)}`,
    text:
      `Hi ${owner.name},\n\n${booking.player.name} cancelled their booking. The slot is free again.\n\n` +
      `${details(booking)}\nPhone: ${booking.player.phone}\n` +
      (late ? 'This was less than 6 hours before the start (late cancellation).\n' : '') +
      `\nSee your bookings: ${config.frontendUrl}/manage/bookings`,
  });
}

// Flow 2, step 3 (for the player): confirms their own cancellation.
async function emailPlayerCancelled(booking, { late }) {
  await sendEmail({
    to: booking.player.email,
    subject: `FushaGo: booking cancelled (${formatWhen(booking.startsAt)})`,
    text:
      `Hi ${booking.player.name},\n\nYour booking is cancelled.\n\n${details(booking)}\n\n` +
      (late
        ? 'Because it was less than 6 hours before the start, you got ½ strike. ' +
          '2 strikes within 60 days means the venue must approve your next bookings.\n'
        : 'It was more than 6 hours before the start, so it was free (no strike).\n') +
      `\nBook another time: ${config.frontendUrl}/find`,
  });
}

// Flow 2, step 5: the owner cancelled. The player is told at once and gets no strike.
async function emailPlayerOwnerCancelled(booking, reason) {
  await sendEmail({
    to: booking.player.email,
    subject: `FushaGo: ${booking.pitch.venue.name} cancelled your booking (${formatWhen(booking.startsAt)})`,
    text:
      `Hi ${booking.player.name},\n\nSorry! ${booking.pitch.venue.name} had to cancel your booking.\n` +
      `Reason: ${reason}\n\n${details(booking)}\n\n` +
      'This does not count as a strike for you.\n' +
      `Book another time: ${config.frontendUrl}/find`,
  });
}

module.exports = { emailReminder, emailOwnerPlayerCancelled, emailPlayerCancelled, emailPlayerOwnerCancelled };
