// EVERY endpoint of the back end, one block each, with two tests:
//   works:   it does its job for the right person
//   refuses: it says no (signed out, wrong role, someone else's data, or a broken rule)
//
// The last test compares this list with the real routes of the app. If you add an
// endpoint and forget to test it here, that test fails and tells you which one.
// The deeper tests of each business rule are in the other files in this folder.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, prisma, request, PASSWORD, createUser, createVenue, signIn, slot, listRoutes, PHOTO, wish, fakeAi } = require('./helpers');
const { outbox } = require('../src/lib/mailer');
const { activeSlotKey } = require('../src/lib/rules');
const { HOUR_MS, todayLocal, addDays, dayOfWeek } = require('../src/lib/time');

const visitor = () => request(app);
let player, otherPlayer, owner, otherOwner, staff, admin; // signed-in "browsers"
let playerUser, ownerUser;
let venue, pitch;

before(async () => {
  playerUser = await createUser();
  ownerUser = await createUser({ role: 'OWNER' });
  const staffUser = await createUser({ role: 'STAFF' });
  ({ venue, pitch } = await createVenue({ ownerId: ownerUser.id, city: 'Prishtinë' }));
  await prisma.venueStaff.create({ data: { venueId: venue.id, userId: staffUser.id } });
  [player, otherPlayer, owner, otherOwner, staff, admin] = await Promise.all([
    signIn(playerUser),
    signIn(await createUser()),
    signIn(ownerUser),
    signIn(await createUser({ role: 'OWNER' })),
    signIn(staffUser),
    signIn(await createUser({ role: 'ADMIN' })),
  ]);
});
after(() => prisma.$disconnect());

// Puts a booking straight into the database. Every call uses a new hour, so they never collide.
let nextHour = 0;
async function newBooking({ startsAt, status = 'CONFIRMED' } = {}) {
  startsAt ??= slot(3 + Math.floor(nextHour / 24), nextHour++ % 24);
  return prisma.booking.create({
    data: {
      pitchId: pitch.id, playerId: playerUser.id, createdById: playerUser.id, startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR_MS), priceCents: 2500, status, activeSlot: activeSlotKey(pitch.id, startsAt),
    },
  });
}
// A game that started `hours` hours ago (for Played / No-show).
const startedAgo = (hours) => new Date(Math.floor(Date.now() / HOUR_MS) * HOUR_MS - hours * HOUR_MS);

const statusOf = async (call) => (await call).status;
const person = (email) => ({ name: 'Test Person', email, phone: '+383 44 123 456', password: PASSWORD });
const venueBody = { name: 'New Arena', city: 'Prizren', address: 'Rruga 1', phone: '+383 44 111 222' };
const pitchBody = { name: 'Pitch B', surface: 'INDOOR', playersPerSide: 5, priceCents: 2000 };
const weekly = (hour) => ({ teamName: 'Team A', dayOfWeek: dayOfWeek(addDays(todayLocal(), 2)), startHour: hour, startDate: todayLocal() });
const block = (fromHour) => ({ date: addDays(todayLocal(), 2), fromHour, toHour: fromHour + 1, reason: 'Repairs' });

const covered = [];
function endpoint(name, { works, refuses }) {
  covered.push(name);
  describe(name, () => {
    test('works', works);
    test('refuses what it must refuse', refuses);
  });
}

// ---------- Public ----------

endpoint('GET /health', {
  works: async () => assert.deepEqual((await visitor().get('/health')).body, { status: 'ok', database: 'connected' }),
  refuses: async () => assert.equal(await statusOf(visitor().post('/health').send({})), 404), // only reading
});

endpoint('POST /api/auth/register', {
  works: async () => {
    const res = await visitor().post('/api/auth/register').send(person('new-player@test.local'));
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'PLAYER');
    assert.ok(outbox.some((m) => m.to === 'new-player@test.local')); // the welcome email
  },
  refuses: async () => {
    assert.equal(await statusOf(visitor().post('/api/auth/register').send({ ...person('x@test.local'), password: 'short' })), 400);
    assert.equal(await statusOf(visitor().post('/api/auth/register').send(person(playerUser.email))), 409); // email already used
  },
});

endpoint('POST /api/auth/register-owner', {
  works: async () => {
    const res = await visitor().post('/api/auth/register-owner').send(person('new-owner@test.local'));
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'OWNER');
  },
  refuses: async () => {
    assert.equal(await statusOf(visitor().post('/api/auth/register-owner').send(person('not-an-email'))), 400);
    const res = await visitor().post('/api/auth/register-owner').send({ ...person('boss@test.local'), role: 'ADMIN' });
    assert.equal(res.body.user.role, 'OWNER'); // nobody can make themselves an admin
  },
});

endpoint('POST /api/auth/login', {
  works: async () => assert.equal(await statusOf(visitor().post('/api/auth/login').send({ email: playerUser.email, password: PASSWORD })), 200),
  refuses: async () => assert.equal(await statusOf(visitor().post('/api/auth/login').send({ email: playerUser.email, password: 'wrong-password' })), 401),
});

endpoint('POST /api/auth/verify-email', {
  works: async () => {
    await visitor().post('/api/auth/register').send(person('verify@test.local'));
    const token = outbox.findLast((m) => m.to === 'verify@test.local').text.match(/token=([a-f0-9]{64})/)[1];
    assert.equal(await statusOf(visitor().post('/api/auth/verify-email').send({ token })), 200);
    assert.ok((await prisma.user.findUnique({ where: { email: 'verify@test.local' } })).emailVerifiedAt);
  },
  refuses: async () => assert.equal(await statusOf(visitor().post('/api/auth/verify-email').send({ token: 'a'.repeat(64) })), 400),
});

endpoint('GET /api/cities', {
  works: async () => assert.ok((await visitor().get('/api/cities')).body.cities.includes('Prishtinë')),
  refuses: async () => {
    await createVenue({ status: 'PENDING', city: 'Hiddenville' }); // not approved: must stay hidden (rule 13)
    assert.ok(!(await visitor().get('/api/cities')).body.cities.includes('Hiddenville'));
  },
});

endpoint('GET /api/venues', {
  works: async () => {
    const res = await visitor().get('/api/venues').query({ city: 'Prishtinë', date: addDays(todayLocal(), 1) });
    assert.equal(res.status, 200);
    assert.equal(res.body.venues[0].freeSlots, 24);
  },
  refuses: async () => {
    assert.equal(await statusOf(visitor().get('/api/venues')), 400); // no city
    assert.equal(await statusOf(visitor().get('/api/venues').query({ city: 'Prishtinë', date: addDays(todayLocal(), 15) })), 400); // rule 3
  },
});

endpoint('GET /api/venues/:venueId/slots', {
  works: async () => {
    const res = await visitor().get(`/api/venues/${venue.id}/slots?date=${addDays(todayLocal(), 1)}`);
    assert.equal(res.body.pitches[0].slots.length, 24);
  },
  refuses: async () => {
    const hidden = await createVenue({ status: 'SUSPENDED' });
    assert.equal(await statusOf(visitor().get(`/api/venues/${hidden.venue.id}/slots`)), 404);
  },
});

endpoint('GET /api/photos/:fileName', {
  works: async () => {
    const { photo } = (await owner.post(`/api/owner/venues/${venue.id}/photos`).send({ image: PHOTO })).body;
    const res = await visitor().get(photo.url);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'image/png');
  },
  refuses: async () => {
    assert.equal(await statusOf(visitor().get('/api/photos/..%2F..%2F.env')), 404); // only our own photo names
    assert.equal(await statusOf(visitor().get('/api/photos/00000000-0000-0000-0000-000000000000.png')), 404);
  },
});

// ---------- Any signed-in user ----------

endpoint('GET /api/auth/me', {
  works: async () => {
    const res = await player.get('/api/auth/me');
    assert.equal(res.body.user.email, playerUser.email);
    assert.equal(res.body.user.passwordHash, undefined);
  },
  refuses: async () => assert.equal(await statusOf(visitor().get('/api/auth/me')), 401),
});

endpoint('POST /api/auth/logout', {
  works: async () => {
    const browser = await signIn(playerUser);
    assert.equal(await statusOf(browser.post('/api/auth/logout').send({})), 204);
    assert.equal(await statusOf(browser.get('/api/auth/me')), 401);
  },
  refuses: async () => assert.equal(await statusOf(visitor().post('/api/auth/logout').send({})), 401),
});

endpoint('POST /api/auth/resend-verification', {
  works: async () => {
    const user = await createUser({ verified: false });
    assert.equal(await statusOf((await signIn(user)).post('/api/auth/resend-verification').send({})), 200);
    assert.ok(outbox.findLast((m) => m.to === user.email).text.includes('/verify-email?token='));
  },
  refuses: async () => assert.equal(await statusOf(visitor().post('/api/auth/resend-verification').send({})), 401),
});

// ---------- Players ----------

endpoint('POST /api/bookings', {
  works: async () => {
    const browser = await signIn(await createUser());
    const res = await browser.post('/api/bookings').send({ pitchId: pitch.id, startsAt: slot(1, 9) });
    assert.equal(res.status, 201);
    assert.equal(res.body.booking.status, 'CONFIRMED');
  },
  refuses: async () => {
    const body = { pitchId: pitch.id, startsAt: slot(1, 9) };
    assert.equal(await statusOf(visitor().post('/api/bookings').send(body)), 401);
    assert.equal(await statusOf(owner.post('/api/bookings').send(body)), 403);
    assert.equal(await statusOf(otherPlayer.post('/api/bookings').send(body)), 409); // rule 2: just taken
  },
});

endpoint('GET /api/bookings/mine', {
  works: async () => {
    const booking = await newBooking();
    assert.ok((await player.get('/api/bookings/mine')).body.bookings.some((b) => b.id === booking.id));
  },
  refuses: async () => {
    assert.equal(await statusOf(visitor().get('/api/bookings/mine')), 401);
    assert.equal(await statusOf(owner.get('/api/bookings/mine')), 403);
    assert.equal((await otherPlayer.get('/api/bookings/mine')).body.bookings.length, 0); // never someone else's
  },
});

endpoint('GET /api/bookings/:bookingId', {
  works: async () => {
    const booking = await newBooking();
    assert.equal((await player.get(`/api/bookings/${booking.id}`)).body.booking.id, booking.id);
  },
  refuses: async () => {
    const booking = await newBooking();
    assert.equal(await statusOf(visitor().get(`/api/bookings/${booking.id}`)), 401);
    assert.equal(await statusOf(otherPlayer.get(`/api/bookings/${booking.id}`)), 404);
  },
});

endpoint('POST /api/bookings/:bookingId/cancel', {
  works: async () => {
    const booking = await newBooking();
    const res = await player.post(`/api/bookings/${booking.id}/cancel`).send({});
    assert.equal(res.body.booking.status, 'CANCELLED');
    assert.equal(res.body.strike, 0);
  },
  refuses: async () => {
    const booking = await newBooking();
    assert.equal(await statusOf(visitor().post(`/api/bookings/${booking.id}/cancel`).send({})), 401);
    assert.equal(await statusOf(otherPlayer.post(`/api/bookings/${booking.id}/cancel`).send({})), 404);
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'CONFIRMED');
  },
});

endpoint('POST /api/bookings/:bookingId/coming', {
  works: async () => {
    const booking = await newBooking();
    assert.ok((await player.post(`/api/bookings/${booking.id}/coming`).send({})).body.booking.comingAt);
  },
  refuses: async () => {
    const booking = await newBooking({ status: 'PENDING' });
    assert.equal(await statusOf(otherPlayer.post(`/api/bookings/${booking.id}/coming`).send({})), 404);
    assert.equal(await statusOf(player.post(`/api/bookings/${booking.id}/coming`).send({})), 409); // not confirmed yet
  },
});

endpoint('POST /api/ai/find-game', {
  works: async () => {
    fakeAi(wish({ city: 'Prishtinë', dateFrom: addDays(todayLocal(), 2), dateTo: addDays(todayLocal(), 2), fromHour: 18, untilHour: 19 }));
    const res = await player.post('/api/ai/find-game').send({ text: 'the day after tomorrow at 18 or 19 in Prishtina' });
    assert.equal(res.status, 200);
    assert.equal(res.body.suggestions[0].startsAt, slot(2, 18).toISOString());
  },
  refuses: async () => {
    const ai = fakeAi(wish());
    assert.equal(await statusOf(visitor().post('/api/ai/find-game').send({ text: 'tomorrow evening' })), 401);
    assert.equal(await statusOf(owner.post('/api/ai/find-game').send({ text: 'tomorrow evening' })), 403);
    assert.equal(await statusOf(player.post('/api/ai/find-game').send({ text: '' })), 400);
    assert.equal(ai.calls.length, 0); // and none of these paid for an AI call
  },
});

// ---------- Owner, staff, admin: bookings ----------

endpoint('GET /api/manage/bookings', {
  works: async () => {
    const booking = await newBooking({ startsAt: slot(13, 10) });
    for (const browser of [owner, staff, admin]) {
      const res = await browser.get(`/api/manage/bookings?date=${addDays(todayLocal(), 13)}`);
      assert.ok(res.body.venues.some((x) => x.bookings.some((b) => b.id === booking.id)));
    }
  },
  refuses: async () => {
    assert.equal(await statusOf(visitor().get('/api/manage/bookings')), 401);
    assert.equal(await statusOf(player.get('/api/manage/bookings')), 403);
    assert.equal((await otherOwner.get('/api/manage/bookings')).body.venues.length, 0);
  },
});

endpoint('GET /api/manage/requests', {
  works: async () => {
    const asked = await newBooking({ status: 'PENDING' });
    assert.ok((await owner.get('/api/manage/requests')).body.requests.some((r) => r.id === asked.id));
  },
  refuses: async () => {
    assert.equal(await statusOf(player.get('/api/manage/requests')), 403);
    assert.equal((await otherOwner.get('/api/manage/requests')).body.requests.length, 0);
  },
});

endpoint('POST /api/manage/bookings/:bookingId/approve', {
  works: async () => {
    const asked = await newBooking({ status: 'PENDING' });
    assert.equal((await owner.post(`/api/manage/bookings/${asked.id}/approve`).send({})).body.booking.status, 'CONFIRMED');
  },
  refuses: async () => {
    const asked = await newBooking({ status: 'PENDING' });
    assert.equal(await statusOf(staff.post(`/api/manage/bookings/${asked.id}/approve`).send({})), 403);
    assert.equal(await statusOf(otherOwner.post(`/api/manage/bookings/${asked.id}/approve`).send({})), 404);
  },
});

endpoint('POST /api/manage/bookings/:bookingId/decline', {
  works: async () => {
    const asked = await newBooking({ status: 'PENDING' });
    const res = await owner.post(`/api/manage/bookings/${asked.id}/decline`).send({ reason: 'Tournament' });
    assert.equal(res.body.booking.status, 'CANCELLED');
  },
  refuses: async () => {
    const asked = await newBooking({ status: 'PENDING' });
    assert.equal(await statusOf(player.post(`/api/manage/bookings/${asked.id}/decline`).send({})), 403);
    assert.equal(await statusOf(otherOwner.post(`/api/manage/bookings/${asked.id}/decline`).send({})), 404);
  },
});

endpoint('POST /api/manage/bookings/:bookingId/cancel', {
  works: async () => {
    const booking = await newBooking();
    const res = await owner.post(`/api/manage/bookings/${booking.id}/cancel`).send({ reason: 'Broken lights' });
    assert.equal(res.body.booking.status, 'CANCELLED');
    assert.ok(outbox.findLast((m) => m.to === playerUser.email).text.includes('Broken lights'));
  },
  refuses: async () => {
    const booking = await newBooking();
    assert.equal(await statusOf(owner.post(`/api/manage/bookings/${booking.id}/cancel`).send({})), 400); // a reason is required
    assert.equal(await statusOf(staff.post(`/api/manage/bookings/${booking.id}/cancel`).send({ reason: 'Broken lights' })), 403);
    assert.equal(await statusOf(otherOwner.post(`/api/manage/bookings/${booking.id}/cancel`).send({ reason: 'Broken lights' })), 404);
  },
});

endpoint('POST /api/manage/bookings/:bookingId/played', {
  works: async () => {
    const booking = await newBooking({ startsAt: startedAgo(2) });
    assert.equal((await staff.post(`/api/manage/bookings/${booking.id}/played`).send({})).body.booking.status, 'PLAYED');
  },
  refuses: async () => {
    const future = await newBooking();
    assert.equal(await statusOf(owner.post(`/api/manage/bookings/${future.id}/played`).send({})), 422); // not started yet
    assert.equal(await statusOf(otherOwner.post(`/api/manage/bookings/${future.id}/played`).send({})), 404);
    assert.equal(await statusOf(admin.post(`/api/manage/bookings/${future.id}/played`).send({})), 403);
  },
});

endpoint('POST /api/manage/bookings/:bookingId/no-show', {
  works: async () => {
    const booking = await newBooking({ startsAt: startedAgo(3) });
    assert.equal((await owner.post(`/api/manage/bookings/${booking.id}/no-show`).send({})).body.booking.status, 'NO_SHOW');
    assert.equal(await prisma.strike.count({ where: { bookingId: booking.id, points: 1 } }), 1); // rule 6
  },
  refuses: async () => {
    const old = await newBooking({ startsAt: startedAgo(30) });
    assert.equal(await statusOf(owner.post(`/api/manage/bookings/${old.id}/no-show`).send({})), 422); // more than 24 h ago
    assert.equal(await statusOf(player.post(`/api/manage/bookings/${old.id}/no-show`).send({})), 403);
  },
});

// ---------- Owner: venue set-up ----------

endpoint('GET /api/owner/venues', {
  works: async () => assert.ok((await owner.get('/api/owner/venues')).body.venues.some((x) => x.id === venue.id)),
  refuses: async () => {
    assert.equal(await statusOf(visitor().get('/api/owner/venues')), 401);
    assert.equal(await statusOf(player.get('/api/owner/venues')), 403);
    assert.ok(!(await otherOwner.get('/api/owner/venues')).body.venues.some((x) => x.id === venue.id));
  },
});

endpoint('POST /api/owner/venues', {
  works: async () => {
    const res = await otherOwner.post('/api/owner/venues').send(venueBody);
    assert.equal(res.status, 201);
    assert.equal(res.body.venue.status, 'PENDING'); // waits for an admin
  },
  refuses: async () => {
    assert.equal(await statusOf(staff.post('/api/owner/venues').send(venueBody)), 403);
    assert.equal(await statusOf(owner.post('/api/owner/venues').send({ ...venueBody, phone: 'abc' })), 400);
  },
});

endpoint('GET /api/owner/venues/:venueId', {
  works: async () => assert.equal((await owner.get(`/api/owner/venues/${venue.id}`)).body.venue.name, venue.name),
  refuses: async () => assert.equal(await statusOf(otherOwner.get(`/api/owner/venues/${venue.id}`)), 404),
});

endpoint('PUT /api/owner/venues/:venueId', {
  works: async () => {
    const res = await owner.put(`/api/owner/venues/${venue.id}`).send({ ...venueBody, city: 'Prishtinë', name: 'Better Name' });
    assert.equal(res.body.venue.name, 'Better Name');
  },
  refuses: async () => {
    assert.equal(await statusOf(otherOwner.put(`/api/owner/venues/${venue.id}`).send(venueBody)), 404);
    assert.equal(await statusOf(owner.put(`/api/owner/venues/${venue.id}`).send({ ...venueBody, name: '' })), 400);
  },
});

endpoint('POST /api/owner/venues/:venueId/photos', {
  works: async () => {
    const res = await owner.post(`/api/owner/venues/${venue.id}/photos`).send({ image: PHOTO });
    assert.equal(res.status, 201);
    assert.match(res.body.photo.url, /^\/api\/photos\/[a-f0-9-]{36}\.png$/);
  },
  refuses: async () => {
    const url = `/api/owner/venues/${venue.id}/photos`;
    const notAnImage = `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}`;
    assert.equal(await statusOf(visitor().post(url).send({ image: PHOTO })), 401);
    assert.equal(await statusOf(otherOwner.post(url).send({ image: PHOTO })), 404);
    assert.equal(await statusOf(owner.post(url).send({ image: notAnImage })), 400);
    const full = await createVenue({ ownerId: ownerUser.id });
    await prisma.venuePhoto.createMany({ data: [1, 2, 3, 4].map((n) => ({ venueId: full.venue.id, fileName: `full-${n}.png` })) });
    assert.equal(await statusOf(owner.post(`/api/owner/venues/${full.venue.id}/photos`).send({ image: PHOTO })), 422); // 4 at most
  },
});

endpoint('DELETE /api/owner/photos/:photoId', {
  works: async () => {
    const { photo } = (await owner.post(`/api/owner/venues/${venue.id}/photos`).send({ image: PHOTO })).body;
    assert.equal(await statusOf(owner.delete(`/api/owner/photos/${photo.id}`).type('json')), 204);
    assert.equal(await statusOf(visitor().get(photo.url)), 404); // the file is gone too
  },
  refuses: async () => {
    const { photo } = (await owner.post(`/api/owner/venues/${venue.id}/photos`).send({ image: PHOTO })).body;
    assert.equal(await statusOf(otherOwner.delete(`/api/owner/photos/${photo.id}`).type('json')), 404);
    assert.equal(await statusOf(visitor().get(photo.url)), 200);
  },
});

endpoint('PUT /api/owner/venues/:venueId/hours', {
  works: async () => {
    const mine = await createVenue({ ownerId: ownerUser.id });
    const res = await owner.put(`/api/owner/venues/${mine.venue.id}/hours`).send({ days: [{ dayOfWeek: 1, openHour: 16, closeHour: 24 }] });
    assert.equal(res.body.venue.openingHours.length, 1);
  },
  refuses: async () => {
    assert.equal(await statusOf(otherOwner.put(`/api/owner/venues/${venue.id}/hours`).send({ days: [] })), 404);
    assert.equal(await statusOf(owner.put(`/api/owner/venues/${venue.id}/hours`).send({ days: [{ dayOfWeek: 1, openHour: 20, closeHour: 18 }] })), 400);
  },
});

endpoint('POST /api/owner/venues/:venueId/pitches', {
  works: async () => {
    const mine = await createVenue({ ownerId: ownerUser.id });
    assert.equal(await statusOf(owner.post(`/api/owner/venues/${mine.venue.id}/pitches`).send(pitchBody)), 201);
  },
  refuses: async () => {
    assert.equal(await statusOf(otherOwner.post(`/api/owner/venues/${venue.id}/pitches`).send(pitchBody)), 404);
    assert.equal(await statusOf(owner.post(`/api/owner/venues/${venue.id}/pitches`).send({ ...pitchBody, priceCents: -5 })), 400);
  },
});

endpoint('PUT /api/owner/pitches/:pitchId', {
  works: async () => {
    const mine = await createVenue({ ownerId: ownerUser.id });
    const res = await owner.put(`/api/owner/pitches/${mine.pitch.id}`).send({ ...pitchBody, priceCents: 2700 });
    assert.equal(res.body.pitch.priceCents, 2700);
  },
  refuses: async () => assert.equal(await statusOf(otherOwner.put(`/api/owner/pitches/${pitch.id}`).send(pitchBody)), 404),
});

endpoint('POST /api/owner/pitches/:pitchId/recurring', {
  works: async () => {
    const mine = await createVenue({ ownerId: ownerUser.id });
    const res = await owner.post(`/api/owner/pitches/${mine.pitch.id}/recurring`).send(weekly(20));
    assert.equal(res.status, 201);
    assert.ok(res.body.created >= 2);
  },
  refuses: async () => {
    assert.equal(await statusOf(otherOwner.post(`/api/owner/pitches/${pitch.id}/recurring`).send(weekly(20))), 404);
    assert.equal(await statusOf(owner.post(`/api/owner/pitches/${pitch.id}/recurring`).send({ ...weekly(20), teamName: '' })), 400);
  },
});

endpoint('DELETE /api/owner/recurring/:recurringId', {
  works: async () => {
    const mine = await createVenue({ ownerId: ownerUser.id });
    const { recurring } = (await owner.post(`/api/owner/pitches/${mine.pitch.id}/recurring`).send(weekly(21))).body;
    assert.equal(await statusOf(owner.delete(`/api/owner/recurring/${recurring.id}`).type('json')), 204);
    assert.equal(await prisma.booking.count({ where: { recurringId: recurring.id, status: 'CONFIRMED' } }), 0);
  },
  refuses: async () => {
    const mine = await createVenue({ ownerId: ownerUser.id });
    const { recurring } = (await owner.post(`/api/owner/pitches/${mine.pitch.id}/recurring`).send(weekly(21))).body;
    assert.equal(await statusOf(otherOwner.delete(`/api/owner/recurring/${recurring.id}`).type('json')), 404);
  },
});

endpoint('POST /api/owner/pitches/:pitchId/blocks', {
  works: async () => assert.equal(await statusOf(owner.post(`/api/owner/pitches/${pitch.id}/blocks`).send(block(6))), 201),
  refuses: async () => {
    await newBooking({ startsAt: slot(2, 8) });
    assert.equal(await statusOf(owner.post(`/api/owner/pitches/${pitch.id}/blocks`).send(block(8))), 409); // rule 10: has a booking
    assert.equal(await statusOf(otherOwner.post(`/api/owner/pitches/${pitch.id}/blocks`).send(block(10))), 404);
  },
});

endpoint('DELETE /api/owner/blocks/:blockId', {
  works: async () => {
    const res = await owner.post(`/api/owner/pitches/${pitch.id}/blocks`).send(block(11));
    assert.equal(await statusOf(owner.delete(`/api/owner/blocks/${res.body.block.id}`).type('json')), 204);
  },
  refuses: async () => {
    const res = await owner.post(`/api/owner/pitches/${pitch.id}/blocks`).send(block(12));
    assert.equal(await statusOf(otherOwner.delete(`/api/owner/blocks/${res.body.block.id}`).type('json')), 404);
  },
});

// ---------- Admin ----------

endpoint('GET /api/admin/settings', {
  works: async () => assert.equal((await admin.get('/api/admin/settings')).body.claudeKey.isSet, false),
  refuses: async () => {
    assert.equal(await statusOf(visitor().get('/api/admin/settings')), 401);
    assert.equal(await statusOf(owner.get('/api/admin/settings')), 403);
  },
});

endpoint('PUT /api/admin/settings/claude-key', {
  works: async () => {
    const res = await admin.put('/api/admin/settings/claude-key').send({ apiKey: 'sk-ant-TESTONLY-1234567890' });
    assert.equal(res.body.claudeKey.preview, 'sk-ant-…7890'); // never the whole key
    await prisma.setting.deleteMany();
  },
  refuses: async () => {
    assert.equal(await statusOf(player.put('/api/admin/settings/claude-key').send({ apiKey: 'sk-ant-TESTONLY-1234567890' })), 403);
    assert.equal(await statusOf(admin.put('/api/admin/settings/claude-key').send({ apiKey: 'hello' })), 400);
  },
});

endpoint('GET /api/admin/venues', {
  works: async () => assert.ok((await admin.get('/api/admin/venues?status=APPROVED')).body.venues.some((x) => x.id === venue.id)),
  refuses: async () => {
    assert.equal(await statusOf(owner.get('/api/admin/venues')), 403);
    assert.equal(await statusOf(admin.get('/api/admin/venues?status=NONSENSE')), 400);
  },
});

endpoint('POST /api/admin/venues/:venueId/approve', {
  works: async () => {
    const waiting = await createVenue({ status: 'PENDING' });
    const res = await admin.post(`/api/admin/venues/${waiting.venue.id}/approve`).send({});
    assert.equal(res.body.venue.status, 'APPROVED');
    assert.ok(res.body.venue.trialEndsAt); // the free trial started
  },
  refuses: async () => {
    const waiting = await createVenue({ status: 'PENDING', ownerId: ownerUser.id });
    assert.equal(await statusOf(owner.post(`/api/admin/venues/${waiting.venue.id}/approve`).send({})), 403); // not your own venue!
    assert.equal(await statusOf(admin.post('/api/admin/venues/999999/approve').send({})), 404);
  },
});

endpoint('POST /api/admin/venues/:venueId/suspend', {
  works: async () => {
    const open = await createVenue();
    assert.equal((await admin.post(`/api/admin/venues/${open.venue.id}/suspend`).send({})).body.venue.status, 'SUSPENDED');
  },
  refuses: async () => {
    const waiting = await createVenue({ status: 'PENDING' });
    assert.equal(await statusOf(otherOwner.post(`/api/admin/venues/${waiting.venue.id}/suspend`).send({})), 403);
    assert.equal(await statusOf(admin.post(`/api/admin/venues/${waiting.venue.id}/suspend`).send({})), 409); // only approved ones
  },
});

// ---------- Is anything missing? ----------

test('every endpoint of the app is tested in this file', () => {
  assert.deepEqual([...covered].sort(), listRoutes().sort());
});
