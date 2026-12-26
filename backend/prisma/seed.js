// Development test data: one user for every role, venues, pitches and bookings.
// Run it with: npm run seed   (it DELETES all data first — development only!)
//
// Every test account uses the password: Password123!
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const prisma = require('../src/db');
const config = require('../src/config');
const { todayLocal, addDays, localToUtc, HOUR_MS, DAY_MS } = require('../src/lib/time');
const { activeSlotKey } = require('../src/lib/rules');
const { savePhoto, deletePhoto } = require('../src/lib/photo-storage');

const PASSWORD = 'Password123!';

async function main() {
  if (config.isProduction) throw new Error('The seed script deletes all data. Never run it in production.');

  // 1. Empty every table (children first, because of the links between tables).
  for (const photo of await prisma.venuePhoto.findMany()) await deletePhoto(photo.fileName); // the picture files
  await prisma.venuePhoto.deleteMany();
  await prisma.strike.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.recurringBooking.deleteMany();
  await prisma.slotBlock.deleteMany();
  await prisma.pitch.deleteMany();
  await prisma.openingHours.deleteMany();
  await prisma.venueStaff.deleteMany();
  await prisma.venue.deleteMany();
  await prisma.session.deleteMany();
  await prisma.user.deleteMany();

  // 2. Users — one per role, plus extra players for testing the rules.
  const passwordHash = await bcrypt.hash(PASSWORD, 12);
  const verified = new Date();
  const user = (email, name, role, phone, emailVerifiedAt = verified) =>
    prisma.user.create({ data: { email, name, role, phone, passwordHash, emailVerifiedAt } });

  const admin = await user('admin@fushago.test', 'Fiona Admin', 'ADMIN', '+383 44 000 001');
  const owner = await user('owner@fushago.test', 'Arben Owner', 'OWNER', '+383 44 000 002');
  const owner2 = await user('owner2@fushago.test', 'Besnik Owner', 'OWNER', '+389 70 000 003');
  const staff = await user('staff@fushago.test', 'Drita Staff', 'STAFF', '+383 44 000 004');
  const player = await user('player@fushago.test', 'Luan Player', 'PLAYER', '+383 44 000 005');
  const player2 = await user('player2@fushago.test', 'Erion Player', 'PLAYER', '+383 44 000 006');
  const strikes = await user('strikes@fushago.test', 'Gent Strikes', 'PLAYER', '+383 44 000 007');
  await user('unverified@fushago.test', 'Nora Unverified', 'PLAYER', '+383 44 000 008', null);

  // 3. Venues. Only APPROVED venues with an active trial/subscription are visible.
  const everyDay = (openHour, closeHour) =>
    [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openHour, closeHour }));
  const trialEndsAt = new Date(Date.now() + 90 * DAY_MS);

  const arena = await prisma.venue.create({
    data: {
      ownerId: owner.id,
      name: 'Arena Sport Prishtina',
      city: 'Prishtinë',
      address: 'Rruga Agim Ramadani 15, Prishtinë',
      phone: '+383 44 123 456',
      description: 'Two artificial-grass pitches with floodlights.',
      status: 'APPROVED',
      subscriptionStatus: 'TRIAL',
      trialEndsAt,
      openingHours: { create: everyDay(16, 24) },
      pitches: {
        create: [
          { name: 'Pitch 1', surface: 'OUTDOOR', priceCents: 2500, peakPriceCents: 3000, peakFromHour: 20 },
          { name: 'Pitch 2 (indoor)', surface: 'INDOOR', priceCents: 3000 },
        ],
      },
      staff: { create: { userId: staff.id } },
    },
    include: { pitches: { orderBy: { id: 'asc' } } },
  });

  const dardania = await prisma.venue.create({
    data: {
      ownerId: owner.id,
      name: 'Fusha Dardania',
      city: 'Prishtinë',
      address: 'Lagjja Dardania, Prishtinë',
      phone: '+383 44 654 321',
      status: 'APPROVED',
      subscriptionStatus: 'ACTIVE',
      // Monday–Saturday 17–23, closed on Sunday
      openingHours: { create: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openHour: 17, closeHour: 23 })) },
      pitches: { create: [{ name: 'Main pitch', priceCents: 2000 }] },
    },
  });

  const tetova = await prisma.venue.create({
    data: {
      ownerId: owner2.id,
      name: 'Tetova Futsal',
      city: 'Tetovë',
      address: 'Rruga Ilindenska 40, Tetovë',
      phone: '+389 70 111 222',
      status: 'APPROVED',
      subscriptionStatus: 'ACTIVE',
      openingHours: { create: everyDay(15, 24) },
      pitches: { create: [{ name: 'Futsal hall', surface: 'INDOOR', priceCents: 2200, peakPriceCents: 2800, peakFromHour: 19 }] },
    },
    include: { pitches: true },
  });

  // Pictures for the venues: small drawings from prisma/seed-photos/.
  const addPhotos = async (venue, ...names) => {
    for (const name of names) {
      const file = fs.readFileSync(path.join(__dirname, 'seed-photos', `${name}.webp`));
      const fileName = await savePhoto(`data:image/webp;base64,${file.toString('base64')}`);
      await prisma.venuePhoto.create({ data: { venueId: venue.id, fileName } });
    }
  };
  await addPhotos(arena, 'outdoor-night', 'indoor-hall', 'goal-close');
  await addPhotos(dardania, 'pitch-above');
  await addPhotos(tetova, 'indoor-hall');

  // Hidden venues (rule 13): waiting for approval, and subscription ended.
  await prisma.venue.create({
    data: {
      ownerId: owner2.id,
      name: 'Fusha e Re (waiting for approval)',
      city: 'Prizren',
      address: 'Prizren',
      phone: '+383 44 999 999',
      status: 'PENDING',
      openingHours: { create: everyDay(16, 23) },
      pitches: { create: [{ name: 'Pitch A', priceCents: 2000 }] },
    },
  });
  await prisma.venue.create({
    data: {
      ownerId: owner2.id,
      name: 'Old Pitch (subscription ended)',
      city: 'Prishtinë',
      address: 'Prishtinë',
      phone: '+383 44 888 888',
      status: 'APPROVED',
      subscriptionStatus: 'EXPIRED',
      openingHours: { create: everyDay(16, 23) },
      pitches: { create: [{ name: 'Pitch A', priceCents: 1500 }] },
    },
  });

  // 4. Bookings and blocks for tomorrow, so the slot screen shows grey slots.
  const tomorrow = addDays(todayLocal(), 1);
  const [pitch1, pitch2] = arena.pitches;

  const booking = (pitch, booker, startsAt, extra = {}) =>
    prisma.booking.create({
      data: {
        pitchId: pitch.id,
        playerId: booker.id,
        createdById: booker.id,
        startsAt,
        endsAt: new Date(startsAt.getTime() + HOUR_MS),
        priceCents: pitch.priceCents,
        status: 'CONFIRMED',
        activeSlot: activeSlotKey(pitch.id, startsAt),
        ...extra,
      },
    });

  // player2 already booked Arena Pitch 1 tomorrow at 21:00 (peak price).
  await booking(pitch1, player2, localToUtc(tomorrow, 21), { priceCents: 3000 });
  // A booking at the Tetovë venue (owner2 sees it, owner must NOT).
  await booking(tetova.pitches[0], player2, localToUtc(tomorrow, 20), { priceCents: 2800 });

  // The owner closed Pitch 2 tomorrow 18:00–20:00 for maintenance (rule 10).
  await prisma.slotBlock.create({
    data: { pitchId: pitch2.id, startsAt: localToUtc(tomorrow, 18), endsAt: localToUtc(tomorrow, 20), reason: 'Maintenance' },
  });

  // 5. A player with 2 no-shows in the last 60 days → new bookings are PENDING (rule 7).
  for (const daysAgo of [10, 20]) {
    const startsAt = localToUtc(addDays(todayLocal(), -daysAgo), 20);
    const noShow = await booking(pitch1, strikes, startsAt, { status: 'NO_SHOW' });
    await prisma.strike.create({
      data: { playerId: strikes.id, bookingId: noShow.id, reason: 'NO_SHOW', points: 1, createdAt: new Date(startsAt.getTime() + 2 * HOUR_MS) },
    });
  }

  // ...and that player already sent one request: the owner must approve or decline it.
  await booking(pitch2, strikes, localToUtc(tomorrow, 22), { status: 'PENDING' });

  console.log('Seed done. Test accounts (password for all: %s):', PASSWORD);
  console.table([
    { email: admin.email, role: 'ADMIN' },
    { email: owner.email, role: 'OWNER (Arena Sport Prishtina, Fusha Dardania)' },
    { email: owner2.email, role: 'OWNER (Tetova Futsal + 2 hidden venues)' },
    { email: staff.email, role: 'STAFF (Arena Sport Prishtina)' },
    { email: player.email, role: 'PLAYER' },
    { email: player2.email, role: 'PLAYER (has bookings tomorrow)' },
    { email: strikes.email, role: 'PLAYER (2 strikes → bookings need approval; 1 request waiting)' },
    { email: 'unverified@fushago.test', role: 'PLAYER (email not confirmed)' },
  ]);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
