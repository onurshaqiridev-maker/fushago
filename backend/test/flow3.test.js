// Tests for flow 3: owner sign-up, venue set-up, admin approval, weekly bookings,
// blocked slots (rule 10), Played / No-show (rule 6).
// Run with: npm test
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, prisma, request, createUser, createVenue, signIn, slot } = require('./helpers');
const { outbox } = require('../src/lib/mailer');
const { activeSlotKey } = require('../src/lib/rules');
const { HOUR_MS, todayLocal, addDays, dayOfWeek } = require('../src/lib/time');
const { generateRecurringBookings } = require('../src/lib/recurring');
const { markOldGamesPlayed } = require('../src/lib/auto-played');

after(() => prisma.$disconnect());

const venueBody = { name: 'Fusha Test', city: 'Ferizaj', address: 'Rruga 1', phone: '+383 44 111 222' };
const pitchBody = { name: 'Pitch A', surface: 'OUTDOOR', playersPerSide: 5, priceCents: 2500, peakPriceCents: 3000, peakFromHour: 20 };
const allWeek = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openHour: 8, closeHour: 24 }));

// An owner with a fully set-up venue (still PENDING).
async function ownerWithVenue() {
  const owner = await createUser({ role: 'OWNER' });
  const agent = await signIn(owner);
  const venue = (await agent.post('/api/owner/venues').send(venueBody)).body.venue;
  await agent.put(`/api/owner/venues/${venue.id}/hours`).send({ days: allWeek });
  const pitch = (await agent.post(`/api/owner/venues/${venue.id}/pitches`).send(pitchBody)).body.pitch;
  return { owner, agent, venue, pitch };
}

describe('owner sign-up (flow 3, step 1)', () => {
  test('creates an OWNER, even if the body asks for ADMIN', async () => {
    const res = await request(app).post('/api/auth/register-owner').send({
      name: 'Venue Boss', email: `boss${Date.now()}@test.local`, phone: '+383 44 123 456', password: 'Password123!', role: 'ADMIN',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'OWNER');
  });

  test('normal sign-up still creates a PLAYER', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Player One', email: `p${Date.now()}@test.local`, phone: '+383 44 123 456', password: 'Password123!', role: 'OWNER',
    });
    assert.equal(res.body.user.role, 'PLAYER');
  });
});

describe('venue set-up (flow 3, steps 1–3)', () => {
  test('a new venue is PENDING and hidden from players', async () => {
    const { venue } = await ownerWithVenue();
    assert.equal(venue.status, 'PENDING');
    const res = await request(app).get(`/api/venues/${venue.id}/slots?date=${todayLocal()}`);
    assert.equal(res.status, 404);
  });

  test('opening hours and pitch with prices are saved', async () => {
    const { agent, venue } = await ownerWithVenue();
    const res = await agent.get(`/api/owner/venues/${venue.id}`);
    assert.equal(res.body.venue.openingHours.length, 7);
    assert.equal(res.body.venue.pitches[0].peakPriceCents, 3000);
  });

  test('bad input → 400', async () => {
    const { agent, venue } = await ownerWithVenue();
    assert.equal((await agent.post('/api/owner/venues').send({ ...venueBody, name: '' })).status, 400);
    assert.equal((await agent.put(`/api/owner/venues/${venue.id}/hours`).send({ days: [{ dayOfWeek: 1, openHour: 20, closeHour: 18 }] })).status, 400);
    assert.equal((await agent.put(`/api/owner/venues/${venue.id}/hours`).send({ days: [{ dayOfWeek: 1, openHour: 8, closeHour: 9 }, { dayOfWeek: 1, openHour: 8, closeHour: 9 }] })).status, 400);
    assert.equal((await agent.post(`/api/owner/venues/${venue.id}/pitches`).send({ ...pitchBody, surface: 'MOON' })).status, 400);
    assert.equal((await agent.post(`/api/owner/venues/${venue.id}/pitches`).send({ ...pitchBody, priceCents: 12.5 })).status, 400);
  });

  test("another owner's venue and pitch → 404", async () => {
    const { venue, pitch } = await ownerWithVenue();
    const other = await signIn(await createUser({ role: 'OWNER' }));
    assert.equal((await other.get(`/api/owner/venues/${venue.id}`)).status, 404);
    assert.equal((await other.put(`/api/owner/venues/${venue.id}`).send(venueBody)).status, 404);
    assert.equal((await other.put(`/api/owner/venues/${venue.id}/hours`).send({ days: [] })).status, 404);
    assert.equal((await other.put(`/api/owner/pitches/${pitch.id}`).send(pitchBody)).status, 404);
    assert.equal((await other.get('/api/owner/venues')).body.venues.length, 0);
  });

  test('players, staff and admins can not use owner routes', async () => {
    for (const role of ['PLAYER', 'STAFF', 'ADMIN']) {
      assert.equal((await (await signIn(await createUser({ role }))).get('/api/owner/venues')).status, 403);
    }
  });

  test('rule 9: a new price does not change existing bookings', async () => {
    const owner = await createUser({ role: 'OWNER' });
    const { pitch } = await createVenue({ ownerId: owner.id });
    const player = await createUser();
    const booked = await (await signIn(player)).post('/api/bookings').send({ pitchId: pitch.id, startsAt: slot(2, 10).toISOString() });
    await (await signIn(owner)).put(`/api/owner/pitches/${pitch.id}`).send({ ...pitchBody, priceCents: 9900 });
    assert.equal((await prisma.booking.findUnique({ where: { id: booked.body.booking.id } })).priceCents, 2500);
  });
});

describe('admin approves venues (flow 3, step 5)', () => {
  test('approve → visible to players, 3-month trial starts, owner emailed', async () => {
    const { owner, venue } = await ownerWithVenue();
    const admin = await signIn(await createUser({ role: 'ADMIN' }));
    const pending = await admin.get('/api/admin/venues?status=PENDING');
    assert.ok(pending.body.venues.some((x) => x.id === venue.id));

    const res = await admin.post(`/api/admin/venues/${venue.id}/approve`).send({});
    assert.equal(res.status, 200);
    assert.equal(res.body.venue.status, 'APPROVED');
    assert.equal(res.body.venue.subscriptionStatus, 'TRIAL');
    const days = (new Date(res.body.venue.trialEndsAt) - Date.now()) / (24 * HOUR_MS);
    assert.ok(days > 88 && days < 93);
    assert.ok(outbox.findLast((m) => m.to === owner.email).subject.includes('approved'));
    assert.equal((await request(app).get(`/api/venues/${venue.id}/slots?date=${todayLocal()}`)).status, 200);
  });

  test('a venue without pitches or opening hours can not be approved', async () => {
    const owner = await signIn(await createUser({ role: 'OWNER' }));
    const venue = (await owner.post('/api/owner/venues').send(venueBody)).body.venue;
    const admin = await signIn(await createUser({ role: 'ADMIN' }));
    assert.equal((await admin.post(`/api/admin/venues/${venue.id}/approve`).send({})).status, 422);
  });

  test('suspend hides it again; owners can not approve', async () => {
    const { agent, venue } = await ownerWithVenue();
    assert.equal((await agent.post(`/api/admin/venues/${venue.id}/approve`).send({})).status, 403);
    const admin = await signIn(await createUser({ role: 'ADMIN' }));
    await admin.post(`/api/admin/venues/${venue.id}/approve`).send({});
    assert.equal((await admin.post(`/api/admin/venues/${venue.id}/suspend`).send({})).status, 200);
    assert.equal((await request(app).get(`/api/venues/${venue.id}/slots?date=${todayLocal()}`)).status, 404);
  });
});

describe('weekly bookings (flow 3, step 4)', () => {
  // The weekday 3 days from now, so the first game is in the future.
  const date = () => addDays(todayLocal(), 3);

  test('creates bookings for the next 14 days, which players see as taken', async () => {
    const { agent, pitch } = await ownerWithVenue();
    const res = await agent.post(`/api/owner/pitches/${pitch.id}/recurring`).send({
      teamName: 'Team Dardania', dayOfWeek: dayOfWeek(date()), startHour: 20, startDate: todayLocal(),
    });
    assert.equal(res.status, 201);
    assert.ok(res.body.created >= 2);
    const bookings = await prisma.booking.findMany({ where: { recurringId: res.body.recurring.id } });
    assert.ok(bookings.every((b) => b.guestName === 'Team Dardania' && b.status === 'CONFIRMED' && b.priceCents === 3000));

    // Running again adds nothing new.
    assert.equal((await generateRecurringBookings({ recurringId: res.body.recurring.id })).created, 0);
  });

  test('a week a player already booked is skipped', async () => {
    const owner = await createUser({ role: 'OWNER' });
    const { pitch } = await createVenue({ ownerId: owner.id });
    const player = await createUser();
    const startsAt = slot(3, 20);
    await (await signIn(player)).post('/api/bookings').send({ pitchId: pitch.id, startsAt: startsAt.toISOString() });
    const res = await (await signIn(owner)).post(`/api/owner/pitches/${pitch.id}/recurring`).send({
      teamName: 'Team B', dayOfWeek: dayOfWeek(date()), startHour: 20, startDate: todayLocal(),
    });
    assert.equal(res.status, 201);
    assert.ok(res.body.skipped.some((s) => new Date(s).getTime() === startsAt.getTime()));
  });

  test('outside opening hours → 422; stopping frees the future slots', async () => {
    const { agent, pitch } = await ownerWithVenue();
    const closed = await agent.post(`/api/owner/pitches/${pitch.id}/recurring`).send({
      teamName: 'Night Owls', dayOfWeek: 1, startHour: 3, startDate: todayLocal(),
    });
    assert.equal(closed.status, 422);

    const res = await agent.post(`/api/owner/pitches/${pitch.id}/recurring`).send({
      teamName: 'Team C', dayOfWeek: dayOfWeek(date()), startHour: 18, startDate: todayLocal(),
    });
    assert.equal((await agent.delete(`/api/owner/recurring/${res.body.recurring.id}`).set('Content-Type', 'application/json')).status, 204);
    const active = await prisma.booking.count({ where: { recurringId: res.body.recurring.id, status: 'CONFIRMED' } });
    assert.equal(active, 0);
    // A stopped weekly booking makes no new bookings.
    assert.equal((await generateRecurringBookings({ recurringId: res.body.recurring.id })).created, 0);
  });
});

describe('blocking slots (rule 10)', () => {
  test('a block makes the slots "blocked" for players; removing it frees them', async () => {
    const owner = await createUser({ role: 'OWNER' });
    const { pitch } = await createVenue({ ownerId: owner.id });
    const agent = await signIn(owner);
    const date = addDays(todayLocal(), 2);
    const res = await agent.post(`/api/owner/pitches/${pitch.id}/blocks`).send({ date, fromHour: 18, toHour: 20, reason: 'Tournament' });
    assert.equal(res.status, 201);

    const booking = await (await signIn(await createUser())).post('/api/bookings').send({ pitchId: pitch.id, startsAt: slot(2, 19).toISOString() });
    assert.equal(booking.status, 409);

    assert.equal((await agent.delete(`/api/owner/blocks/${res.body.block.id}`).set('Content-Type', 'application/json')).status, 204);
  });

  test('a slot that has a booking can not be blocked', async () => {
    const owner = await createUser({ role: 'OWNER' });
    const { pitch } = await createVenue({ ownerId: owner.id });
    await (await signIn(await createUser())).post('/api/bookings').send({ pitchId: pitch.id, startsAt: slot(2, 19).toISOString() });
    const res = await (await signIn(owner)).post(`/api/owner/pitches/${pitch.id}/blocks`).send({
      date: addDays(todayLocal(), 2), fromHour: 18, toHour: 21, reason: 'Tournament',
    });
    assert.equal(res.status, 409);
  });

  test("another owner's pitch → 404", async () => {
    const { pitch } = await createVenue();
    const other = await signIn(await createUser({ role: 'OWNER' }));
    const res = await other.post(`/api/owner/pitches/${pitch.id}/blocks`).send({ date: addDays(todayLocal(), 2), fromHour: 18, toHour: 20, reason: 'x x' });
    assert.equal(res.status, 404);
  });
});

describe('Played / No-show (flow 3, step 7 and rule 6)', () => {
  // A confirmed booking that started `hoursAgo` hours ago.
  async function pastGame(hoursAgo = 2) {
    const owner = await createUser({ role: 'OWNER' });
    const player = await createUser();
    const { venue, pitch } = await createVenue({ ownerId: owner.id });
    const startsAt = new Date(Math.floor((Date.now() - hoursAgo * HOUR_MS) / HOUR_MS) * HOUR_MS);
    const booking = await prisma.booking.create({
      data: {
        pitchId: pitch.id, playerId: player.id, createdById: player.id, startsAt,
        endsAt: new Date(startsAt.getTime() + HOUR_MS), priceCents: 2500, status: 'CONFIRMED',
        activeSlot: activeSlotKey(pitch.id, startsAt),
      },
    });
    return { owner, player, venue, booking };
  }

  test('no-show → 1 strike and an email to the player', async () => {
    const { owner, player, booking } = await pastGame();
    const res = await (await signIn(owner)).post(`/api/manage/bookings/${booking.id}/no-show`).send({});
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.status, 'NO_SHOW');
    const strikes = await prisma.strike.findMany({ where: { playerId: player.id } });
    assert.equal(strikes.length, 1);
    assert.equal(strikes[0].points, 1);
    assert.ok(outbox.findLast((m) => m.to === player.email).subject.includes('no-show'));
    // Only once.
    assert.equal((await (await signIn(owner)).post(`/api/manage/bookings/${booking.id}/no-show`).send({})).status, 409);
  });

  test('staff of the venue can mark Played; no strike', async () => {
    const { player, venue, booking } = await pastGame();
    const staff = await createUser({ role: 'STAFF' });
    await prisma.venueStaff.create({ data: { venueId: venue.id, userId: staff.id } });
    const res = await (await signIn(staff)).post(`/api/manage/bookings/${booking.id}/played`).send({});
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.status, 'PLAYED');
    assert.equal(await prisma.strike.count({ where: { playerId: player.id } }), 0);
  });

  test('not before the start, not after 24 hours; admins, players and other owners can not', async () => {
    const future = await pastGame(-3);
    assert.equal((await (await signIn(future.owner)).post(`/api/manage/bookings/${future.booking.id}/played`).send({})).status, 422);
    const old = await pastGame(30);
    assert.equal((await (await signIn(old.owner)).post(`/api/manage/bookings/${old.booking.id}/no-show`).send({})).status, 422);

    const { booking } = await pastGame();
    assert.equal((await (await signIn(await createUser({ role: 'ADMIN' }))).post(`/api/manage/bookings/${booking.id}/no-show`).send({})).status, 403);
    assert.equal((await (await signIn(await createUser())).post(`/api/manage/bookings/${booking.id}/no-show`).send({})).status, 403);
    assert.equal((await (await signIn(await createUser({ role: 'OWNER' }))).post(`/api/manage/bookings/${booking.id}/no-show`).send({})).status, 404);
  });

  test('games nobody marked within 24 hours count as Played', async () => {
    const old = await pastGame(30);
    const recent = await pastGame(3);
    await markOldGamesPlayed();
    assert.equal((await prisma.booking.findUnique({ where: { id: old.booking.id } })).status, 'PLAYED');
    assert.equal((await prisma.booking.findUnique({ where: { id: recent.booking.id } })).status, 'CONFIRMED');
  });
});
