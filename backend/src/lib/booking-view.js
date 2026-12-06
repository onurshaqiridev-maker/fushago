// Turns a booking from the database into what we send to the front end.
const { cancellationDeadline, perPersonCents, requestAnswerDeadline } = require('./rules');

// Prisma `include` that loads what bookingView() needs.
const bookingInclude = { pitch: { include: { venue: true } } };

function bookingView(booking) {
  const { pitch } = booking;
  const { venue } = pitch;
  return {
    id: booking.id,
    status: booking.status,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    priceCents: booking.priceCents,
    perPersonCents: perPersonCents(booking.priceCents, pitch.playersPerSide),
    cancellationDeadline: cancellationDeadline(booking.startsAt),
    cancelReason: booking.cancelReason, // e.g. why the owner declined a request
    // Rule 7: a request not answered by this time is declined automatically.
    answerBy: booking.status === 'PENDING' ? requestAnswerDeadline(booking.startsAt) : null,
    createdAt: booking.createdAt,
    pitch: { id: pitch.id, name: pitch.name, surface: pitch.surface, playersPerSide: pitch.playersPerSide },
    venue: { id: venue.id, name: venue.name, city: venue.city, address: venue.address, phone: venue.phone },
  };
}

module.exports = { bookingInclude, bookingView };
