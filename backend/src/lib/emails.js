// The text of EVERY email FushaGo sends, in our brand voice:
// direct, friendly, energetic. Short sentences, clear times and prices.
// How it looks: email-layout.js. How it is sent: mailer.js.
const config = require('../config');
const { TIME_ZONE } = require('./time');
const { requestAnswerDeadline } = require('./rules');
const { sendEmail } = require('./mailer');
const { emailLayout } = require('./email-layout');

const page = (path) => `${config.frontendUrl}${path}`;
const euro = (cents) => `€${(cents / 100).toFixed(2)}`;
const send = (to, subject, content) => sendEmail({ to, subject, ...emailLayout(content) });

// "Tuesday 8 December at 20:00" in local time.
function formatWhen(moment) {
  return moment.toLocaleString('en-GB', {
    timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
}

// The facts every booking email shows. `booking` must include `pitch.venue`.
function facts(booking) {
  const { pitch } = booking;
  return [
    ['Where', `${pitch.venue.name}, ${pitch.venue.address}`],
    ['Pitch', pitch.name],
    ['When', formatWhen(booking.startsAt)],
    ['Price', `${euro(booking.priceCents)}, pay at the venue`],
  ];
}

// ---------- Account ----------

// Welcome + confirm the email (rule 11).
function emailWelcome(user, link, days) {
  return send(user.email, 'Welcome to FushaGo! Confirm your email', {
    title: 'Welcome to the team! ⚽',
    lines: [
      `Hi ${user.name},`,
      user.role === 'OWNER'
        ? 'Good to have you. Confirm your email, then add your venue, pitches and prices.'
        : "You're one tap away from your next game. Confirm your email and book a pitch.",
    ],
    buttons: [{ label: 'Confirm my email', url: link }],
    after: [`The link works for ${days} days. Didn't sign up? Just ignore this email.`],
  });
}

// ---------- Flow 1: booking ----------

function emailBookingConfirmed(player, booking) {
  return send(player.email, `You're booked: ${booking.pitch.venue.name}, ${formatWhen(booking.startsAt)}`, {
    title: "You're booked! ⚽",
    lines: [`Hi ${player.name},`, 'The pitch is yours. Tell the team!'],
    facts: facts(booking),
    buttons: [{ label: 'See your booking', url: page(`/bookings/${booking.id}`) }],
    after: ["Can't make it? Cancel for free until 6 hours before the start."],
  });
}

function emailRequestSent(player, booking) {
  return send(player.email, `Request sent: ${booking.pitch.venue.name}, ${formatWhen(booking.startsAt)}`, {
    title: 'Request sent',
    lines: [`Hi ${player.name},`, 'We asked the venue. You hear from us as soon as they answer.'],
    facts: facts(booking),
    buttons: [{ label: 'See your request', url: page(`/bookings/${booking.id}`) }],
    after: [`No answer by ${formatWhen(requestAnswerDeadline(booking.startsAt))}? Then it's cancelled, with no strike.`],
  });
}

// Rule 7: tell the venue owner a request is waiting.
function emailOwnerNewRequest(owner, player, booking) {
  return send(owner.email, `FushaGo: new booking request – ${booking.pitch.venue.name}, ${formatWhen(booking.startsAt)}`, {
    title: 'New booking request',
    lines: [
      `Hi ${owner.name},`,
      `${player.name} wants to play at your venue. They had no-shows or late cancellations recently, so you decide.`,
    ],
    facts: [...facts(booking), ['Phone', player.phone]],
    buttons: [{ label: 'Approve or decline', url: page('/manage/bookings') }],
    after: [`Answer by ${formatWhen(requestAnswerDeadline(booking.startsAt))}. After that, it's declined automatically.`],
  });
}

// Rule 7: the three answers to a request.
function emailRequestApproved(booking) {
  return send(booking.player.email, `FushaGo: request approved (${formatWhen(booking.startsAt)})`, {
    title: "They said yes. You're booked! ⚽",
    lines: [`Hi ${booking.player.name},`, `${booking.pitch.venue.name} approved your booking. See you on the pitch!`],
    facts: facts(booking),
    buttons: [{ label: 'See your booking', url: page(`/bookings/${booking.id}`) }],
  });
}

function emailRequestDeclined(booking, reason) {
  return send(booking.player.email, `FushaGo: request declined (${formatWhen(booking.startsAt)})`, {
    title: 'Not this time',
    lines: [`Hi ${booking.player.name},`, `${booking.pitch.venue.name} can't take this booking. You get no strike.`],
    facts: [...facts(booking), ...(reason ? [['Reason', reason]] : [])],
    buttons: [{ label: 'Find another time', url: page('/find') }],
  });
}

function emailRequestExpired(booking) {
  return send(booking.player.email, `FushaGo: request declined (${formatWhen(booking.startsAt)})`, {
    title: 'No answer from the venue',
    lines: [
      `Hi ${booking.player.name},`,
      `${booking.pitch.venue.name} did not answer in time, so we cancelled your request. You get no strike.`,
    ],
    facts: facts(booking),
    buttons: [{ label: 'Find another pitch', url: page('/find') }],
  });
}

// ---------- Flow 2: reminder and cancellation ----------

// Step 1: 3 hours before, with "We're coming" and "Cancel booking".
function emailReminder(booking) {
  return send(booking.player.email, `FushaGo reminder: football today at ${booking.pitch.venue.name}`, {
    title: 'Game time in 3 hours! ⚽',
    lines: [`Hi ${booking.player.name},`, 'Boots packed? Tell the venue your team is coming.'],
    facts: facts(booking),
    buttons: [
      { label: "We're coming", url: page(`/bookings/${booking.id}?answer=coming`) },
      { label: 'Cancel booking', url: page(`/bookings/${booking.id}?answer=cancel`) },
    ],
    after: ['Cancelling now is a late cancellation (½ strike), but it frees the pitch for another team.'],
  });
}

// Steps 2–3: confirms the player's own cancellation.
function emailPlayerCancelled(booking, { late }) {
  return send(booking.player.email, `FushaGo: booking cancelled (${formatWhen(booking.startsAt)})`, {
    title: 'Booking cancelled',
    lines: [
      `Hi ${booking.player.name},`,
      late
        ? 'It was less than 6 hours before the start, so you got ½ strike. With 2 strikes in 60 days, venues must approve your bookings.'
        : 'Done. It was free, and you get no strike.',
    ],
    facts: facts(booking),
    buttons: [{ label: 'Book another time', url: page('/find') }],
  });
}

// Step 4: the owner hears about every cancellation. `booking` must include `pitch.venue.owner`.
function emailOwnerPlayerCancelled(booking, { late }) {
  const { owner } = booking.pitch.venue;
  return send(owner.email, `FushaGo: booking cancelled – ${booking.pitch.venue.name}, ${formatWhen(booking.startsAt)}`, {
    title: 'A slot is free again',
    lines: [
      `Hi ${owner.name},`,
      `${booking.player.name} cancelled. Other players can book this slot now.` +
        (late ? ' It was a late cancellation, so they got ½ strike.' : ''),
    ],
    facts: [...facts(booking), ['Phone', booking.player.phone]],
    buttons: [{ label: 'See your bookings', url: page('/manage/bookings') }],
  });
}

// Step 5: the owner cancelled. The player hears it at once and gets no strike.
function emailPlayerOwnerCancelled(booking, reason) {
  return send(booking.player.email, `FushaGo: ${booking.pitch.venue.name} cancelled your booking (${formatWhen(booking.startsAt)})`, {
    title: 'Sorry, your game is off',
    lines: [`Hi ${booking.player.name},`, `${booking.pitch.venue.name} had to cancel. This does not count as a strike for you.`],
    facts: [['Reason', reason], ...facts(booking)],
    buttons: [{ label: 'Find another pitch', url: page('/find') }],
  });
}

// ---------- Flow 3: venue owners ----------

// Step 5: an admin approved the venue. `trialEndsAt` is only given the first time.
function emailVenueApproved(venue, trialEndsAt) {
  const until = trialEndsAt?.toLocaleDateString('en-GB', { timeZone: TIME_ZONE, day: 'numeric', month: 'long', year: 'numeric' });
  return send(venue.owner.email, `FushaGo: ${venue.name} is approved 🎉`, {
    title: "You're live! 🎉",
    lines: [
      `Hi ${venue.owner.name},`,
      `Players can now find and book ${venue.name}.`,
      ...(until ? [`Your free trial runs until ${until}.`] : []),
    ],
    buttons: [{ label: 'See your bookings', url: page('/manage/bookings') }],
  });
}

// Step 7: the venue marked a no-show (rule 6: 1 strike).
function emailNoShow(booking) {
  const { venue } = booking.pitch;
  return send(booking.player.email, `FushaGo: marked as no-show (${formatWhen(booking.startsAt)})`, {
    title: 'You missed your game',
    lines: [
      `Hi ${booking.player.name},`,
      `${venue.name} marked your booking as a no-show. That's 1 strike. With 2 strikes in 60 days, venues must approve your bookings.`,
    ],
    facts: facts(booking),
    after: [`Is this a mistake? Call the venue: ${venue.phone}`],
  });
}

module.exports = {
  emailWelcome,
  emailBookingConfirmed,
  emailRequestSent,
  emailOwnerNewRequest,
  emailRequestApproved,
  emailRequestDeclined,
  emailRequestExpired,
  emailReminder,
  emailPlayerCancelled,
  emailOwnerPlayerCancelled,
  emailPlayerOwnerCancelled,
  emailVenueApproved,
  emailNoShow,
};
