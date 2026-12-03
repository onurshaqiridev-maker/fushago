// Sample data for building and testing. Run it with:  npm run seed
// ⚠️ It DELETES everything in the database first, then adds made-up venues.
// Use it only on your own computer (dev.db), never on the real website.
// The venues, people and phone numbers are invented: they are not real businesses.
require('dotenv').config();
const prisma = require('../src/db');
const { todayLocal, addDays, localToUtc } = require('../src/time');
const { createAdmin } = require('./create-admin');

const ONE_HOUR = 60 * 60 * 1000;

// Opening hours: weekdays 16:00–24:00, weekend 10:00–24:00.
const OPENING_HOURS = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
  dayOfWeek: day,
  openHour: day === 0 || day === 6 ? 10 : 16,
  closeHour: 24,
}));

// Prices are in euro cents: 2500 = €25.00
const VENUES = [
  {
    name: 'Arena Ylli',
    city: 'Prishtinë',
    address: 'Rruga e Agimit 12',
    phone: '+383 44 000 101',
    description: '2 fusha me bar artificial, dushe dhe parking falas.',
    pitches: [
      { name: 'Fusha 1', surface: 'OUTDOOR', priceCents: 2500, peakPriceCents: 3000, peakFromHour: 19 },
      { name: 'Fusha 2', surface: 'INDOOR', priceCents: 3000, peakPriceCents: 3500, peakFromHour: 19 },
    ],
  },
  {
    name: 'Fusha Kodra',
    city: 'Prishtinë',
    address: 'Rruga e Kodrës 4',
    phone: '+383 44 000 102',
    description: 'Fushë e mbuluar, e hapur edhe kur bie shi.',
    pitches: [{ name: 'Fusha 1', surface: 'INDOOR', priceCents: 2000, peakPriceCents: 2500, peakFromHour: 20 }],
  },
  {
    name: 'Sport Center Lumi',
    city: 'Prizren',
    address: 'Rruga e Lumit 8',
    phone: '+383 44 000 103',
    description: 'Pranë lumit, me kafene për tifozët.',
    pitches: [
      { name: 'Fusha A', surface: 'OUTDOOR', priceCents: 2000 },
      { name: 'Fusha B', surface: 'OUTDOOR', priceCents: 2000 },
    ],
  },
  {
    name: 'Fusha e Gjelbër',
    city: 'Tetovë',
    address: 'Rruga e Malit 21',
    phone: '+389 70 000 104',
    description: null,
    pitches: [{ name: 'Fusha 1', surface: 'OUTDOOR', priceCents: 1800, peakPriceCents: 2200, peakFromHour: 19 }],
  },
  {
    name: 'Arena Ura',
    city: 'Shkup',
    address: 'Rruga e Urës 3',
    phone: '+389 70 000 105',
    description: 'Fushë e madhe e mbuluar në qendër të qytetit.',
    pitches: [{ name: 'Fusha 1', surface: 'INDOOR', priceCents: 2500, peakPriceCents: 3000, peakFromHour: 19 }],
  },
];

async function main() {
  // 1. Empty the database (children first, so links don't break).
  await prisma.strike.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.recurringBooking.deleteMany();
  await prisma.slotBlock.deleteMany();
  await prisma.pitch.deleteMany();
  await prisma.openingHours.deleteMany();
  await prisma.venueStaff.deleteMany();
  await prisma.venue.deleteMany();
  await prisma.user.deleteMany();

  // 2. Users. Nobody can log in yet (log in comes in step 2), so the password is a placeholder.
  const owner = await prisma.user.create({
    data: { name: 'Pronari Test', email: 'owner@example.com', phone: '+383 44 000 000', passwordHash: 'no-login-yet', role: 'OWNER' },
  });
  const player = await prisma.user.create({
    data: { name: 'Lojtari Test', email: 'player@example.com', phone: '+383 44 000 001', passwordHash: 'no-login-yet', emailVerifiedAt: new Date() },
  });

  // 3. Approved venues with pitches and opening hours (visible to players).
  const trialEndsAt = new Date(Date.now() + 90 * 24 * ONE_HOUR); // 3-month free trial
  const venues = [];
  for (const v of VENUES) {
    const venue = await prisma.venue.create({
      data: {
        ownerId: owner.id,
        name: v.name,
        city: v.city,
        address: v.address,
        phone: v.phone,
        description: v.description,
        status: 'APPROVED',
        subscriptionStatus: 'TRIAL',
        trialEndsAt,
        pitches: { create: v.pitches },
        openingHours: { create: OPENING_HOURS },
      },
      include: { pitches: true },
    });
    venues.push(venue);
  }

  // 4. One venue still waiting for admin approval. It must NOT show on the website (rule 13).
  await prisma.venue.create({
    data: {
      ownerId: owner.id, name: 'Fusha e Re (pret aprovim)', city: 'Prishtinë', address: 'Rruga e Re 1',
      phone: '+383 44 000 106', status: 'PENDING',
      pitches: { create: [{ name: 'Fusha 1', priceCents: 2000 }] },
      openingHours: { create: OPENING_HOURS },
    },
  });

  // 5. Some bookings, so a few slots show as taken.
  const today = todayLocal();
  const tomorrow = addDays(today, 1);
  const ylli1 = venues[0].pitches[0];
  const ylli2 = venues[0].pitches[1];
  const kodra = venues[1].pitches[0];

  const book = (pitch, date, hour) => {
    const startsAt = localToUtc(date, hour);
    return prisma.booking.create({
      data: {
        pitchId: pitch.id, playerId: player.id, createdById: player.id,
        startsAt, endsAt: new Date(startsAt.getTime() + ONE_HOUR),
        priceCents: pitch.peakFromHour != null && hour >= pitch.peakFromHour ? pitch.peakPriceCents : pitch.priceCents,
      },
    });
  };
  await book(ylli1, today, 20);
  await book(ylli1, today, 21);
  await book(ylli2, today, 20);
  await book(kodra, today, 21);
  await book(ylli1, tomorrow, 19);
  await book(kodra, tomorrow, 20);

  // A cancelled booking: its slot must stay FREE.
  const cancelled = await book(kodra, tomorrow, 18);
  await prisma.booking.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED', cancelledAt: new Date() } });

  // 6. A weekly team: every Tuesday 20:00 on Arena Ylli, Fusha 2 (flow 3, step 4).
  await prisma.recurringBooking.create({
    data: { pitchId: ylli2.id, teamName: 'Ekipi Dardania', dayOfWeek: 2, startHour: 20, startDate: localToUtc(today, 0) },
  });

  // 7. The owner closed Fusha 1 tomorrow 22:00–24:00 for maintenance (rule 10).
  await prisma.slotBlock.create({
    data: { pitchId: ylli1.id, startsAt: localToUtc(tomorrow, 22), endsAt: new Date(localToUtc(tomorrow, 23).getTime() + ONE_HOUR), reason: 'Mirëmbajtje e dritave' },
  });

  // 8. The admin account again (step 1 deleted all users). Settings like the Claude key are kept.
  await createAdmin();

  console.log(`✅ Sample data added: ${venues.length} venues (+1 waiting for approval), 2 users, some bookings.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
