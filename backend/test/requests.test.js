// Tests for rule 7: the owner approves or declines booking requests (PENDING bookings).
// Run with: npm test
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, prisma, request, createUser, createVenue, signIn, slot } = require('./helpers');
const { outbox } = require('../src/lib/mailer');
const { activeSlotKey } = require('../src/lib/rules');
const { HOUR_MS } = require('../src/lib/time');

after(() => prisma.$disconnect());

// A venue with an owner, and one PENDING request from a player.
async function setup({ startsAt = slot(2, 20) } = {}) {
  const owner = await createUser({ role: 'OWNER' });
  const player = await createUser();
  const { venue, pitch } = await createVenue({ ownerId: owner.id });
  const booking = await prisma.booking.create({
    data: {
      pitchId: pitch.id, playerId: player.id, createdById: player.id, startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR_MS), priceCents: 3000, status: 'PENDING',
      activeSlot: activeSlotKey(pitch.id, startsAt),
    },
  });
  return { owner, player, venue, pitch, booking, startsAt };
}

// A player with 2 strike points in the last 60 days (their bookings become requests).
async function playerWithTwoStrikes() {
  const user = await createUser();
  const { pitch } = await createVenue();
  for (let i = 0; i < 2; i++) {
    const startsAt = slot(-5 - i, 20);
    const b = await prisma.booking.create({
      data: { pitchId: pitch.id, playerId: user.id, createdById: user.id, startsAt, endsAt: new Date(startsAt.getTime() + HOUR_MS), priceCents: 2500, status: 'NO_SHOW' },
    });
    await prisma.strike.create({ data: { playerId: user.id, bookingId: b.id, reason: 'NO_SHOW', points: 1 } });
  }
  return user;
}

// The first full hour that starts more than `minutes` from now (slots start on the hour).
function hourAfter(minutes) {
  return new Date(Math.ceil((Date.now() + minutes * 60 * 1000) / HOUR_MS) * HOUR_MS);
}

const approve = (agent, id) => agent.post(`/api/manage/bookings/${id}/approve`).set('Content-Type', 'application/json');
const decline = (agent, id, reason) => agent.post(`/api/manage/bookings/${id}/decline`).send(reason === undefined ? {} : { reason });

describe('owner approves a request', () => {
  test('PENDING → CONFIRMED, and the player gets an email', async () => {
    const { owner, player, booking } = await setup();
    const res = await approve(await signIn(owner), booking.id);
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.status, 'CONFIRMED');
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'CONFIRMED');
    assert.ok(outbox.findLast((m) => m.to === player.email).subject.includes('approved'));
  });

  test('approving twice → 409 the second time', async () => {
    const { owner, booking } = await setup();
    const agent = await signIn(owner);
    assert.equal((await approve(agent, booking.id)).status, 200);
    assert.equal((await approve(agent, booking.id)).status, 409);
  });
});

describe('owner declines a request', () => {
  test('PENDING → CANCELLED with the reason, slot free again, no strike', async () => {
    const { owner, player, venue, pitch, booking, startsAt } = await setup();
    const res = await decline(await signIn(owner), booking.id, 'Tournament that evening');
    assert.equal(res.status, 200);

    const saved = await prisma.booking.findUnique({ where: { id: booking.id } });
    assert.equal(saved.status, 'CANCELLED');
    assert.equal(saved.activeSlot, null);
    assert.equal(saved.cancelReason, 'Tournament that evening');
    assert.equal(saved.cancelledById, owner.id);
    assert.equal(await prisma.strike.count({ where: { playerId: player.id } }), 0);

    const email = outbox.findLast((m) => m.to === player.email);
    assert.ok(email.subject.includes('declined') && email.text.includes('Tournament that evening'));

    // The player sees the reason on their booking.
    const mine = await (await signIn(player)).get(`/api/bookings/${booking.id}`);
    assert.equal(mine.body.booking.cancelReason, 'Tournament that evening');

    // The slot shows as free and another player can book it.
    const date = require('../src/lib/time').localParts(startsAt).date;
    const slots = await request(app).get(`/api/venues/${venue.id}/slots`).query({ date });
    assert.equal(slots.body.pitches[0].slots.find((s) => s.startsAt === startsAt.toISOString()).state, 'free');
    const other = await (await signIn(await createUser())).post('/api/bookings').send({ pitchId: pitch.id, startsAt: startsAt.toISOString() });
    assert.equal(other.status, 201);
  });

  test('the reason is optional', async () => {
    const { owner, booking } = await setup();
    const res = await decline(await signIn(owner), booking.id);
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.cancelReason, null);
  });

  test('a reason longer than 200 characters → 400', async () => {
    const { owner, booking } = await setup();
    assert.equal((await decline(await signIn(owner), booking.id, 'x'.repeat(201))).status, 400);
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'PENDING');
  });
});

describe('only answered once, only when it makes sense', () => {
  test('approve and decline at the same moment → exactly one wins', async () => {
    const { owner, booking } = await setup();
    const agent = await signIn(owner);
    const results = await Promise.all([approve(agent, booking.id), decline(agent, booking.id, 'No')]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  });

  test('a CONFIRMED booking cannot be "approved" or "declined" → 409', async () => {
    const { owner, booking } = await setup();
    await prisma.booking.update({ where: { id: booking.id }, data: { status: 'CONFIRMED' } });
    const agent = await signIn(owner);
    assert.equal((await approve(agent, booking.id)).status, 409);
    assert.equal((await decline(agent, booking.id)).status, 409);
  });

  test('the owner can answer until 1 hour before the start, not later (422)', async () => {
    const late = await setup({ startsAt: new Date(Date.now() + 50 * 60 * 1000) }); // starts in 50 min
    assert.equal((await approve(await signIn(late.owner), late.booking.id)).status, 422);
    const inTime = await setup({ startsAt: new Date(Date.now() + 70 * 60 * 1000) }); // starts in 70 min
    assert.equal((await approve(await signIn(inTime.owner), inTime.booking.id)).status, 200);
  });

  test('requests past their answer deadline are not in the waiting list', async () => {
    const late = await setup({ startsAt: new Date(Date.now() + 50 * 60 * 1000) });
    const res = await (await signIn(late.owner)).get('/api/manage/requests');
    assert.deepEqual(res.body.requests, []);
  });

  test('a request whose start time has passed → 422', async () => {
    const { owner, booking } = await setup({ startsAt: slot(-1, 20) });
    assert.equal((await approve(await signIn(owner), booking.id)).status, 422);
  });
});

describe('who may answer requests', () => {
  test('without sign-in → 401', async () => {
    const { booking } = await setup();
    assert.equal((await approve(request(app), booking.id)).status, 401);
    assert.equal((await decline(request(app), booking.id)).status, 401);
  });

  test('another owner → 404 and nothing changes', async () => {
    const { booking } = await setup();
    const stranger = await signIn(await createUser({ role: 'OWNER' }));
    assert.equal((await approve(stranger, booking.id)).status, 404);
    assert.equal((await decline(stranger, booking.id)).status, 404);
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'PENDING');
  });

  test('staff of that venue, admins and players → 403', async () => {
    const { venue, player, booking } = await setup();
    const staff = await createUser({ role: 'STAFF' });
    await prisma.venueStaff.create({ data: { venueId: venue.id, userId: staff.id } });
    for (const user of [staff, await createUser({ role: 'ADMIN' }), player]) {
      const agent = await signIn(user);
      assert.equal((await approve(agent, booking.id)).status, 403, user.role);
      assert.equal((await decline(agent, booking.id)).status, 403, user.role);
    }
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'PENDING');
  });
});

describe('list of waiting requests', () => {
  test("an owner sees only their own venues' upcoming requests", async () => {
    const a = await setup();
    const b = await setup();
    await setup({ startsAt: slot(-1, 20) }); // past request: not listed

    const res = await (await signIn(a.owner)).get('/api/manage/requests');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.requests.map((r) => r.id), [a.booking.id]);
    assert.ok(res.body.requests[0].player.name);
    assert.equal(res.body.requests.some((r) => r.id === b.booking.id), false);
  });

  test('a player cannot see the requests list → 403', async () => {
    const agent = await signIn(await createUser());
    assert.equal((await agent.get('/api/manage/requests')).status, 403);
  });
});

describe('the owner is emailed when a new request arrives', () => {
  test('a request → the venue owner gets an email with a link to answer it', async () => {
    const owner = await createUser({ role: 'OWNER' });
    const { pitch } = await createVenue({ ownerId: owner.id });
    const player = await playerWithTwoStrikes();

    const res = await (await signIn(player)).post('/api/bookings').send({ pitchId: pitch.id, startsAt: slot(2, 20).toISOString() });
    assert.equal(res.body.booking.status, 'PENDING');

    const email = outbox.findLast((m) => m.to === owner.email);
    assert.ok(email, 'the owner got an email');
    assert.ok(email.subject.includes('new booking request'));
    assert.ok(email.text.includes(player.name) && email.text.includes('/manage/bookings'));
  });

  test('a normal (confirmed) booking → no email to the owner', async () => {
    const owner = await createUser({ role: 'OWNER' });
    const { pitch } = await createVenue({ ownerId: owner.id });
    const res = await (await signIn(await createUser())).post('/api/bookings').send({ pitchId: pitch.id, startsAt: slot(2, 20).toISOString() });
    assert.equal(res.body.booking.status, 'CONFIRMED');
    assert.equal(outbox.some((m) => m.to === owner.email), false);
  });
});

describe('requests nobody answered are declined at the start time', () => {
  const { declineExpiredRequests, REASON } = require('../src/lib/expire-requests');

  test('1 minute before the deadline → still waiting; at the deadline (1 h before the start) → declined', async () => {
    const { player, booking, startsAt } = await setup();
    const deadline = new Date(startsAt.getTime() - HOUR_MS);

    await declineExpiredRequests(new Date(deadline.getTime() - 60 * 1000));
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'PENDING');

    await declineExpiredRequests(deadline);
    const saved = await prisma.booking.findUnique({ where: { id: booking.id } });
    assert.equal(saved.status, 'CANCELLED');
    assert.equal(saved.activeSlot, null); // slot released
    assert.equal(saved.cancelReason, REASON);
    assert.equal(saved.cancelledById, null); // nobody: the system did it
    assert.equal(await prisma.strike.count({ where: { playerId: player.id } }), 0); // no strike

    const email = outbox.findLast((m) => m.to === player.email);
    assert.ok(email.subject.includes('declined') && email.text.includes('did not answer'));
  });

  test('running the check twice declines and emails only once', async () => {
    const { player, booking, startsAt } = await setup();
    await declineExpiredRequests(startsAt);
    const emailsBefore = outbox.filter((m) => m.to === player.email).length;
    await declineExpiredRequests(startsAt);
    assert.equal(outbox.filter((m) => m.to === player.email).length, emailsBefore);
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'CANCELLED');
  });

  test('answered requests and normal bookings are never touched', async () => {
    const { owner, booking, startsAt } = await setup();
    assert.equal((await approve(await signIn(owner), booking.id)).status, 200);

    await declineExpiredRequests(new Date(startsAt.getTime() + HOUR_MS));
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'CONFIRMED');
  });

  test('the player sees the reason on their booking', async () => {
    const { player, booking, startsAt } = await setup();
    await declineExpiredRequests(startsAt);
    const res = await (await signIn(player)).get(`/api/bookings/${booking.id}`);
    assert.equal(res.body.booking.status, 'CANCELLED');
    assert.equal(res.body.booking.cancelReason, REASON);
  });
});

describe('requests must be made at least 2 hours before the start', () => {
  test('player with strikes, less than 2 hours before → 422 and nothing saved', async () => {
    const { pitch } = await createVenue();
    const player = await playerWithTwoStrikes();
    const res = await (await signIn(player)).post('/api/bookings').send({ pitchId: pitch.id, startsAt: hourAfter(60).toISOString() });
    assert.equal(res.status, 422);
    assert.match(res.body.error, /2 hours before/);
    assert.equal(await prisma.booking.count({ where: { playerId: player.id, status: 'PENDING' } }), 0);
  });

  test('player with strikes, more than 2 hours before → request (PENDING) with an answer deadline', async () => {
    const { pitch } = await createVenue();
    const startsAt = hourAfter(180);
    const res = await (await signIn(await playerWithTwoStrikes())).post('/api/bookings').send({ pitchId: pitch.id, startsAt: startsAt.toISOString() });
    assert.equal(res.status, 201);
    assert.equal(res.body.booking.status, 'PENDING');
    assert.equal(new Date(res.body.booking.answerBy).getTime(), startsAt.getTime() - HOUR_MS);
  });

  test('a normal player can still book until 30 minutes before', async () => {
    const { pitch } = await createVenue();
    const res = await (await signIn(await createUser())).post('/api/bookings').send({ pitchId: pitch.id, startsAt: hourAfter(60).toISOString() });
    assert.equal(res.status, 201);
    assert.equal(res.body.booking.status, 'CONFIRMED');
    assert.equal(res.body.booking.answerBy, null);
  });
});
