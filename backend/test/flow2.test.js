// Tests for flow 2: reminder, player cancellation (rule 5), owner cancellation.
// Run with: npm test
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, prisma, request, createUser, createVenue, signIn } = require('./helpers');
const { outbox } = require('../src/lib/mailer');
const { activeSlotKey } = require('../src/lib/rules');
const { HOUR_MS } = require('../src/lib/time');
const { sendDueReminders } = require('../src/lib/reminders');

after(() => prisma.$disconnect());

// A booking `hoursAhead` hours from now (rounded to a whole hour), with its owner and player.
async function setup({ hoursAhead = 24, status = 'CONFIRMED', createdHoursAgo = 48 } = {}) {
  const owner = await createUser({ role: 'OWNER' });
  const player = await createUser();
  const { venue, pitch } = await createVenue({ ownerId: owner.id });
  const startsAt = new Date(Math.ceil((Date.now() + hoursAhead * HOUR_MS) / HOUR_MS) * HOUR_MS);
  const booking = await prisma.booking.create({
    data: {
      pitchId: pitch.id, playerId: player.id, createdById: player.id, startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR_MS), priceCents: 2500, status,
      activeSlot: activeSlotKey(pitch.id, startsAt),
      createdAt: new Date(Date.now() - createdHoursAgo * HOUR_MS),
    },
  });
  return { owner, player, venue, pitch, booking, startsAt };
}

const strikesOf = (player) => prisma.strike.findMany({ where: { playerId: player.id } });
const json = (agent, path, body = {}) => agent.post(path).send(body);

describe('player cancels (rule 5)', () => {
  test('6+ hours before → free: no strike, slot free, owner and player emailed', async () => {
    const { owner, player, booking } = await setup({ hoursAhead: 24 });
    const res = await json(await signIn(player), `/api/bookings/${booking.id}/cancel`);
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.status, 'CANCELLED');
    assert.equal(res.body.booking.cancelledBy, 'player');
    assert.equal(res.body.strike, 0);
    assert.equal((await strikesOf(player)).length, 0);
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).activeSlot, null);
    assert.ok(outbox.some((m) => m.to === owner.email && m.subject.includes('cancelled')));
    assert.ok(outbox.some((m) => m.to === player.email && m.text.includes('no strike')));
  });

  test('less than 6 hours before → allowed, but ½ strike', async () => {
    const { owner, player, booking } = await setup({ hoursAhead: 2 });
    const res = await json(await signIn(player), `/api/bookings/${booking.id}/cancel`);
    assert.equal(res.status, 200);
    assert.equal(res.body.strike, 0.5);
    const strikes = await strikesOf(player);
    assert.equal(strikes.length, 1);
    assert.equal(strikes[0].points, 0.5);
    assert.equal(strikes[0].reason, 'LATE_CANCEL');
    assert.ok(outbox.findLast((m) => m.to === owner.email).text.includes('late cancellation'));
  });

  test('the freed slot can be booked again by someone else', async () => {
    const { player, pitch, booking, startsAt } = await setup({ hoursAhead: 24 });
    await json(await signIn(player), `/api/bookings/${booking.id}/cancel`);
    const other = await createUser();
    const res = await json(await signIn(other), '/api/bookings', { pitchId: pitch.id, startsAt: startsAt.toISOString() });
    assert.equal(res.status, 201);
  });

  test('withdrawing a request (PENDING) late gives no strike', async () => {
    const { player, booking } = await setup({ hoursAhead: 3, status: 'PENDING' });
    const res = await json(await signIn(player), `/api/bookings/${booking.id}/cancel`);
    assert.equal(res.status, 200);
    assert.equal((await strikesOf(player)).length, 0);
  });

  test('cancelling twice → 409, and still only ½ strike', async () => {
    const { player, booking } = await setup({ hoursAhead: 2 });
    const agent = await signIn(player);
    assert.equal((await json(agent, `/api/bookings/${booking.id}/cancel`)).status, 200);
    assert.equal((await json(agent, `/api/bookings/${booking.id}/cancel`)).status, 409);
    assert.equal((await strikesOf(player)).length, 1);
  });

  test('a game that already started can not be cancelled', async () => {
    const { player, booking } = await setup({ hoursAhead: -1.5 });
    assert.equal((await json(await signIn(player), `/api/bookings/${booking.id}/cancel`)).status, 422);
  });

  test("another player's booking → 404, and it stays booked", async () => {
    const { booking } = await setup();
    const res = await json(await signIn(await createUser()), `/api/bookings/${booking.id}/cancel`);
    assert.equal(res.status, 404);
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'CONFIRMED');
  });

  test('owners and visitors can not use the player cancel route', async () => {
    const { owner, booking } = await setup();
    assert.equal((await json(await signIn(owner), `/api/bookings/${booking.id}/cancel`)).status, 403);
    assert.equal((await json(request(app), `/api/bookings/${booking.id}/cancel`)).status, 401);
  });
});

describe('"We\'re coming"', () => {
  test('saves the answer; the owner sees it', async () => {
    const { owner, player, booking, startsAt } = await setup({ hoursAhead: 2 });
    const res = await json(await signIn(player), `/api/bookings/${booking.id}/coming`);
    assert.equal(res.status, 200);
    assert.ok(res.body.booking.comingAt);
    const date = startsAt.toLocaleDateString('en-CA', { timeZone: 'Europe/Belgrade' });
    const day = await (await signIn(owner)).get(`/api/manage/bookings?date=${date}`);
    assert.ok(day.body.venues[0].bookings.find((b) => b.id === booking.id).comingAt);
  });

  test('not for cancelled bookings', async () => {
    const { player, booking } = await setup({ status: 'CANCELLED' });
    assert.equal((await json(await signIn(player), `/api/bookings/${booking.id}/coming`)).status, 409);
  });
});

describe('reminder 3 hours before', () => {
  test('sent once to bookings starting within 3 hours, with both buttons', async () => {
    const { player, booking } = await setup({ hoursAhead: 2 });
    await sendDueReminders();
    const mail = outbox.findLast((m) => m.to === player.email);
    assert.ok(mail.subject.includes('reminder'));
    assert.ok(mail.text.includes(`/bookings/${booking.id}?answer=coming`));
    assert.ok(mail.text.includes(`/bookings/${booking.id}?answer=cancel`));

    const before = outbox.length;
    await sendDueReminders();
    assert.equal(outbox.filter((m, i) => i >= before && m.to === player.email).length, 0); // not twice
  });

  test('not for games more than 3 hours away, cancelled ones, or ones booked in the last 3 hours', async () => {
    const far = await setup({ hoursAhead: 8 });
    const cancelled = await setup({ hoursAhead: 2, status: 'CANCELLED' });
    const justBooked = await setup({ hoursAhead: 2, createdHoursAgo: 0 });
    await sendDueReminders();
    for (const { player } of [far, cancelled, justBooked]) {
      assert.equal(outbox.filter((m) => m.to === player.email).length, 0);
    }
  });
});

describe('owner cancels (flow 2, step 5)', () => {
  test('needs a reason; player emailed at once; no strike; slot free', async () => {
    const { owner, player, booking } = await setup({ hoursAhead: 2 });
    const agent = await signIn(owner);
    assert.equal((await json(agent, `/api/manage/bookings/${booking.id}/cancel`)).status, 400);

    const res = await json(agent, `/api/manage/bookings/${booking.id}/cancel`, { reason: 'Broken lights' });
    assert.equal(res.status, 200);
    assert.equal(res.body.booking.status, 'CANCELLED');
    assert.equal(res.body.booking.cancelReason, 'Broken lights');
    assert.equal((await strikesOf(player)).length, 0);
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).activeSlot, null);
    const mail = outbox.findLast((m) => m.to === player.email);
    assert.ok(mail.text.includes('Broken lights'));
    assert.ok(mail.text.includes('not count as a strike'));

    // The player sees that the venue cancelled it.
    const mine = await (await signIn(player)).get(`/api/bookings/${booking.id}`);
    assert.equal(mine.body.booking.cancelledBy, 'venue');
  });

  test("another owner's booking → 404; staff and players → 403", async () => {
    const { venue, booking } = await setup();
    const reason = { reason: 'Broken lights' };
    const otherOwner = await createUser({ role: 'OWNER' });
    assert.equal((await json(await signIn(otherOwner), `/api/manage/bookings/${booking.id}/cancel`, reason)).status, 404);

    const staff = await createUser({ role: 'STAFF' });
    await prisma.venueStaff.create({ data: { venueId: venue.id, userId: staff.id } });
    assert.equal((await json(await signIn(staff), `/api/manage/bookings/${booking.id}/cancel`, reason)).status, 403);
    assert.equal((await json(await signIn(await createUser()), `/api/manage/bookings/${booking.id}/cancel`, reason)).status, 403);
    assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).status, 'CONFIRMED');
  });

  test('requests must be declined instead; cancelled bookings → 409', async () => {
    const pending = await setup({ status: 'PENDING' });
    const res = await json(await signIn(pending.owner), `/api/manage/bookings/${pending.booking.id}/cancel`, { reason: 'Broken lights' });
    assert.equal(res.status, 409);
    const cancelled = await setup({ status: 'CANCELLED' });
    const res2 = await json(await signIn(cancelled.owner), `/api/manage/bookings/${cancelled.booking.id}/cancel`, { reason: 'Broken lights' });
    assert.equal(res2.status, 409);
  });
});
