// Tests for flow 1: browsing slots and booking, with every business rule.
// Run with: npm test
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, prisma, request, createUser, createVenue, signIn, slot } = require('./helpers');
const rules = require('../src/lib/rules');
const { HOUR_MS, DAY_MS, localParts } = require('../src/lib/time');

after(() => prisma.$disconnect());

// Books a slot as this signed-in agent.
function book(agent, pitchId, startsAt) {
  return agent.post('/api/bookings').send({ pitchId, startsAt: startsAt.toISOString() });
}

// ★ Required test 1: the most important rule — one booking per pitch per slot (rule 2).
describe('rule 2: one booking per pitch per slot', () => {
  test('two players confirm the same slot at the same moment → only one gets it', async () => {
    const { pitch } = await createVenue();
    const anna = await signIn(await createUser());
    const ben = await signIn(await createUser());
    const startsAt = slot(2, 19);

    // Both requests are sent at the same time.
    const [first, second] = await Promise.all([book(anna, pitch.id, startsAt), book(ben, pitch.id, startsAt)]);
    const statuses = [first.status, second.status].sort();

    assert.deepEqual(statuses, [201, 409]);
    const loser = first.status === 409 ? first : second;
    assert.equal(loser.body.error, 'Just taken, pick another time.');
    assert.equal(await prisma.booking.count({ where: { pitchId: pitch.id, startsAt } }), 1);
  });

  test('ten players at once → exactly one booking is saved', async () => {
    const { pitch } = await createVenue();
    const startsAt = slot(3, 18);
    const agents = await Promise.all(Array.from({ length: 10 }, async () => signIn(await createUser())));
    const results = await Promise.all(agents.map((a) => book(a, pitch.id, startsAt)));

    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.equal(results.filter((r) => r.status === 409).length, 9);
    assert.equal(await prisma.booking.count({ where: { pitchId: pitch.id, startsAt } }), 1);
  });

  test('the database itself refuses a second active booking for the same slot', async () => {
    const { pitch } = await createVenue();
    const user = await createUser();
    const startsAt = slot(2, 21);
    const data = {
      pitchId: pitch.id, playerId: user.id, createdById: user.id, startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR_MS), priceCents: 3000, activeSlot: rules.activeSlotKey(pitch.id, startsAt),
    };
    await prisma.booking.create({ data });
    await assert.rejects(prisma.booking.create({ data }), (error) => error.code === 'P2002');
  });

  test('a cancelled booking does not block the slot', async () => {
    const { pitch } = await createVenue();
    const startsAt = slot(2, 17);
    const old = await createUser();
    await prisma.booking.create({
      data: {
        pitchId: pitch.id, playerId: old.id, createdById: old.id, startsAt,
        endsAt: new Date(startsAt.getTime() + HOUR_MS), priceCents: 2500, status: 'CANCELLED', activeSlot: null,
      },
    });
    const res = await book(await signIn(await createUser()), pitch.id, startsAt);
    assert.equal(res.status, 201);
  });

  test('the slots list shows the slot as taken, without saying who booked', async () => {
    const { venue, pitch } = await createVenue();
    const startsAt = slot(1, 20);
    await book(await signIn(await createUser()), pitch.id, startsAt);

    const res = await request(app).get(`/api/venues/${venue.id}/slots`).query({ date: localDate(startsAt) });
    const s = res.body.pitches[0].slots.find((x) => x.startsAt === startsAt.toISOString());
    assert.equal(s.state, 'taken');
    assert.deepEqual(Object.keys(s).sort(), ['endsAt', 'hour', 'priceCents', 'startsAt', 'state']);
  });
});

describe('rule 1: 1-hour slots on the hour, inside opening hours', () => {
  test('a start at :30 → 422', async () => {
    const { pitch } = await createVenue();
    const res = await book(await signIn(await createUser()), pitch.id, new Date(slot(2, 18).getTime() + 30 * 60 * 1000));
    assert.equal(res.status, 422);
  });

  test('outside opening hours → 422', async () => {
    const { venue, pitch } = await createVenue();
    await prisma.openingHours.updateMany({ where: { venueId: venue.id }, data: { openHour: 16, closeHour: 23 } });
    const agent = await signIn(await createUser());
    assert.equal((await book(agent, pitch.id, slot(2, 10))).status, 422);
    assert.equal((await book(agent, pitch.id, slot(2, 23))).status, 422);
    assert.equal((await book(agent, pitch.id, slot(2, 22))).status, 201); // last slot of the day
  });

  test('the booking lasts exactly 1 hour', async () => {
    const { pitch } = await createVenue();
    const res = await book(await signIn(await createUser()), pitch.id, slot(2, 18));
    assert.equal(new Date(res.body.booking.endsAt) - new Date(res.body.booking.startsAt), HOUR_MS);
  });
});

describe('rule 3: book up to 14 days ahead, until 30 minutes before', () => {
  const start = new Date('2026-12-10T19:00:00Z');
  test('29 minutes before → too late', () => {
    assert.ok(rules.bookingWindowError(start, new Date(start.getTime() - 29 * 60 * 1000)));
  });
  test('31 minutes before → fine', () => {
    assert.equal(rules.bookingWindowError(start, new Date(start.getTime() - 31 * 60 * 1000)), null);
  });
  test('exactly 14 days before → fine; 14 days + 1 minute → too far', () => {
    assert.equal(rules.bookingWindowError(start, new Date(start.getTime() - 14 * DAY_MS)), null);
    assert.ok(rules.bookingWindowError(start, new Date(start.getTime() - 14 * DAY_MS - 60 * 1000)));
  });

  test('a slot in the past → 422', async () => {
    const { pitch } = await createVenue();
    const res = await book(await signIn(await createUser()), pitch.id, slot(-1, 20));
    assert.equal(res.status, 422);
  });

  test('16 days ahead → 422', async () => {
    const { pitch } = await createVenue();
    const res = await book(await signIn(await createUser()), pitch.id, slot(16, 20));
    assert.equal(res.status, 422);
  });
});

describe('rule 4: at most 2 future bookings', () => {
  test('the third booking → 422', async () => {
    const { pitch } = await createVenue();
    const agent = await signIn(await createUser());
    assert.equal((await book(agent, pitch.id, slot(2, 10))).status, 201);
    assert.equal((await book(agent, pitch.id, slot(2, 11))).status, 201);
    const third = await book(agent, pitch.id, slot(2, 12));
    assert.equal(third.status, 422);
  });

  test('three quick clicks at the same moment → still only 2 bookings', async () => {
    const { pitch } = await createVenue();
    const user = await createUser();
    const agent = await signIn(user);
    const results = await Promise.all([10, 11, 12].map((h) => book(agent, pitch.id, slot(4, h))));
    assert.equal(results.filter((r) => r.status === 201).length, 2);
    assert.equal(await prisma.booking.count({ where: { playerId: user.id } }), 2);
  });
});

describe('rule 7: 2 strike points in 60 days → booking is a request', () => {
  async function playerWithStrikes(pointsList, daysAgo = 5) {
    const user = await createUser();
    const { pitch } = await createVenue();
    for (const points of pointsList) {
      const startsAt = slot(-daysAgo, 20);
      const b = await prisma.booking.create({
        data: { pitchId: pitch.id, playerId: user.id, createdById: user.id, startsAt, endsAt: new Date(startsAt.getTime() + HOUR_MS), priceCents: 2500, status: 'NO_SHOW' },
      });
      await prisma.strike.create({
        data: { playerId: user.id, bookingId: b.id, reason: points === 1 ? 'NO_SHOW' : 'LATE_CANCEL', points, createdAt: new Date(Date.now() - daysAgo * DAY_MS) },
      });
    }
    return user;
  }

  test('2 points → PENDING', async () => {
    const { pitch } = await createVenue();
    const res = await book(await signIn(await playerWithStrikes([1, 1])), pitch.id, slot(2, 20));
    assert.equal(res.status, 201);
    assert.equal(res.body.booking.status, 'PENDING');
  });

  test('1.5 points → CONFIRMED', async () => {
    const { pitch } = await createVenue();
    const res = await book(await signIn(await playerWithStrikes([1, 0.5])), pitch.id, slot(2, 20));
    assert.equal(res.body.booking.status, 'CONFIRMED');
  });

  test('strikes older than 60 days do not count', async () => {
    const { pitch } = await createVenue();
    const res = await book(await signIn(await playerWithStrikes([1, 1], 61)), pitch.id, slot(2, 20));
    assert.equal(res.body.booking.status, 'CONFIRMED');
  });
});

describe('rule 9: the price is saved with the booking', () => {
  test('normal and peak price, and later price changes do not change the booking', async () => {
    const { pitch } = await createVenue();
    const agent = await signIn(await createUser());
    const normal = await book(agent, pitch.id, slot(2, 18));
    const peak = await book(agent, pitch.id, slot(2, 21));
    assert.equal(normal.body.booking.priceCents, 2500);
    assert.equal(peak.body.booking.priceCents, 3000);
    assert.equal(peak.body.booking.perPersonCents, 300); // rule 12: €30 ÷ 10 players

    await prisma.pitch.update({ where: { id: pitch.id }, data: { priceCents: 9900 } });
    const saved = await agent.get(`/api/bookings/${normal.body.booking.id}`);
    assert.equal(saved.body.booking.priceCents, 2500);
  });
});

describe('rule 10: blocked slots', () => {
  test('a slot blocked by the owner → 409', async () => {
    const { pitch } = await createVenue();
    await prisma.slotBlock.create({ data: { pitchId: pitch.id, startsAt: slot(2, 18), endsAt: slot(2, 20), reason: 'Maintenance' } });
    const agent = await signIn(await createUser());
    assert.equal((await book(agent, pitch.id, slot(2, 19))).status, 409);
    assert.equal((await book(agent, pitch.id, slot(2, 20))).status, 201);
  });
});

describe('rule 11: email must be confirmed', () => {
  test('not confirmed → 403 and nothing saved', async () => {
    const { pitch } = await createVenue();
    const user = await createUser({ verified: false });
    const res = await book(await signIn(user), pitch.id, slot(2, 18));
    assert.equal(res.status, 403);
    assert.equal(await prisma.booking.count({ where: { playerId: user.id } }), 0);
  });
});

describe('rule 13: only approved venues with an active subscription', () => {
  test('a venue waiting for approval is hidden and cannot be booked', async () => {
    const { venue, pitch } = await createVenue({ status: 'PENDING', city: 'Hidden City' });
    assert.equal((await request(app).get(`/api/venues/${venue.id}/slots`)).status, 404);
    assert.deepEqual((await request(app).get('/api/venues').query({ city: 'Hidden City' })).body.venues, []);
    assert.equal((await book(await signIn(await createUser()), pitch.id, slot(2, 18))).status, 404);
  });

  test('a venue whose subscription ended takes no new bookings', async () => {
    const { pitch } = await createVenue({ subscriptionStatus: 'EXPIRED' });
    assert.equal((await book(await signIn(await createUser()), pitch.id, slot(2, 18))).status, 422);
  });
});

describe("other people's data", () => {
  test("a player cannot open another player's booking (404)", async () => {
    const { pitch } = await createVenue();
    const anna = await signIn(await createUser());
    const ben = await signIn(await createUser());
    const annasBooking = (await book(anna, pitch.id, slot(2, 18))).body.booking;

    assert.equal((await anna.get(`/api/bookings/${annasBooking.id}`)).status, 200);
    assert.equal((await ben.get(`/api/bookings/${annasBooking.id}`)).status, 404);
    const bensList = (await ben.get('/api/bookings/mine')).body.bookings;
    assert.equal(bensList.some((b) => b.id === annasBooking.id), false);
  });

  test('owners see only their venues, staff only theirs, admins all', async () => {
    const ownerA = await createUser({ role: 'OWNER' });
    const ownerB = await createUser({ role: 'OWNER' });
    const staffA = await createUser({ role: 'STAFF' });
    const { venue: venueA, pitch: pitchA } = await createVenue({ ownerId: ownerA.id });
    const { venue: venueB, pitch: pitchB } = await createVenue({ ownerId: ownerB.id });
    await prisma.venueStaff.create({ data: { venueId: venueA.id, userId: staffA.id } });

    const startsAt = slot(2, 19);
    const player = await signIn(await createUser());
    await book(player, pitchA.id, startsAt);
    await book(player, pitchB.id, slot(2, 20));
    const date = localDate(startsAt);

    const venueIds = async (user) =>
      (await (await signIn(user)).get('/api/manage/bookings').query({ date })).body.venues.map((v) => v.id);

    assert.deepEqual(await venueIds(ownerA), [venueA.id]);
    assert.deepEqual(await venueIds(ownerB), [venueB.id]);
    assert.deepEqual(await venueIds(staffA), [venueA.id]);
    const adminIds = await venueIds(await createUser({ role: 'ADMIN' }));
    assert.ok(adminIds.includes(venueA.id) && adminIds.includes(venueB.id));

    // The owner sees the new booking with the player's name (flow 1, step 7).
    const res = await (await signIn(ownerA)).get('/api/manage/bookings').query({ date });
    assert.equal(res.body.venues[0].bookings.length, 1);
    assert.ok(res.body.venues[0].bookings[0].player.name);
  });
});

// 'YYYY-MM-DD' of a moment in local time.
function localDate(moment) {
  return localParts(moment).date;
}
