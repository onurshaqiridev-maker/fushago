// Tests for the AI feature "Describe your game". The AI is always a fake here,
// so the tests never send anything to Claude and never cost money.
process.env.AI_RATE_LIMIT = '4'; // so we can reach the limit quickly
const { test, describe, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { prisma, createUser, createVenue, signIn, slot, wish, fakeAi } = require('./helpers');
const { setAiForTests } = require('../src/lib/ai');
const { checkWishes } = require('../src/lib/game-wishes');
const { todayLocal, addDays } = require('../src/lib/time');

const tomorrow = addDays(todayLocal(), 1);
let player, playerUser, indoor;
const ask = (text = 'tomorrow evening') => player.post('/api/ai/find-game').send({ text });

before(async () => {
  await createVenue({ city: 'Prishtinë' }); // outdoor, €25 and €30 from 20:00
  indoor = await createVenue({ city: 'Tetovë' });
  await prisma.pitch.update({ where: { id: indoor.pitch.id }, data: { surface: 'INDOOR' } });
  await createVenue({ city: 'Tetovë', status: 'PENDING' }); // hidden: must never be suggested
});
beforeEach(async () => {
  playerUser = await createUser(); // a new player each time, so nobody reaches the limit by accident
  player = await signIn(playerUser);
});
after(() => prisma.$disconnect());

describe('suggestions are real free slots that fit the wish', () => {
  test('city, day and hours', async () => {
    fakeAi(wish({ city: 'Tetovë', dateFrom: tomorrow, dateTo: tomorrow, fromHour: 18, untilHour: 20 }));
    const { body } = await ask();
    assert.deepEqual(body.suggestions.map((s) => s.startsAt), [18, 19, 20].map((h) => slot(1, h).toISOString()));
    assert.ok(body.suggestions.every((s) => s.venue.id === indoor.venue.id));
    assert.equal(body.understood.city, 'Tetovë');
  });

  test('indoor or outdoor, and the highest price', async () => {
    fakeAi(wish({ dateFrom: tomorrow, dateTo: tomorrow, fromHour: 19, untilHour: 21, surface: 'OUTDOOR', maxPriceEuro: 26 }));
    const { body } = await ask();
    assert.equal(body.suggestions.length, 1); // only 19:00: from 20:00 the price is €30
    assert.equal(body.suggestions[0].priceCents, 2500);
    assert.equal(body.suggestions[0].pitch.surface, 'OUTDOOR');
  });

  test('a slot that is already booked is not suggested', async () => {
    const other = await signIn(await createUser());
    await other.post('/api/bookings').send({ pitchId: indoor.pitch.id, startsAt: slot(2, 18) });
    const day = addDays(todayLocal(), 2);
    fakeAi(wish({ city: 'Tetovë', dateFrom: day, dateTo: day, fromHour: 18, untilHour: 18 }));
    assert.deepEqual((await ask()).body.suggestions, []);
  });

  test('at most 6 suggestions', async () => {
    fakeAi(wish({ dateFrom: tomorrow, dateTo: addDays(tomorrow, 5) }));
    assert.equal((await ask()).body.suggestions.length, 6);
  });
});

describe('what we send to the AI', () => {
  test('the message, the cities and the days, but nothing about the player', async () => {
    const ai = fakeAi(wish());
    await ask('nesër në mbrëmje në Tetovë');
    const sent = JSON.stringify(ai.calls[0]);
    assert.ok(sent.includes('nesër në mbrëmje në Tetovë') && sent.includes(tomorrow) && sent.includes('Prishtinë'));
    assert.ok(!sent.includes(playerUser.name) && !sent.includes(playerUser.email) && !sent.includes(playerUser.phone));
  });
});

describe('when the AI does not help, the player gets a clear message', () => {
  test('AI slow or down → 503, and the normal search still works', async () => {
    fakeAi(new Error('Request timed out.'));
    const res = await ask();
    assert.equal(res.status, 503);
    assert.match(res.body.error, /Pick a city and a date/);
    assert.equal((await player.get('/api/venues').query({ city: 'Tetovë', date: tomorrow })).status, 200);
  });

  test('no API key saved → 503', async () => {
    setAiForTests(null);
    assert.equal((await ask()).status, 503);
  });

  test('the AI refuses or its answer is cut off → 503', async () => {
    fakeAi(wish(), { stop_reason: 'refusal' });
    assert.equal((await ask()).status, 503);
    fakeAi(null, { stop_reason: 'max_tokens' });
    assert.equal((await ask()).status, 503);
  });

  test('not about football → 422; a city we are not in → 422', async () => {
    fakeAi(wish({ isAboutPlaying: false }));
    assert.equal((await ask('write me a poem')).status, 422);
    fakeAi(wish({ city: 'NOT_LISTED' }));
    assert.match((await ask('tomorrow in Paris')).body.error, /Prishtinë, Tetovë/);
  });

  test('wrong values from the AI are replaced by "any"', () => {
    const days = [todayLocal(), tomorrow];
    const checked = checkWishes(
      { isAboutPlaying: true, city: 'Atlantis', dateFrom: '1999-01-01', dateTo: 'soon', fromHour: 40, untilHour: -1, surface: 'MOON', maxPriceEuro: -3 },
      ['Tetovë'], days,
    );
    assert.deepEqual(checked, {
      isAboutPlaying: true, cityNotListed: false, city: null, dateFrom: days[0], dateTo: days[1],
      fromHour: 0, untilHour: 23, surface: null, maxPriceCents: null,
    });
  });
});

test('too many questions in one hour → 429, without asking the AI', async () => {
  const ai = fakeAi(wish());
  for (let i = 0; i < 4; i++) assert.equal((await ask()).status, 200);
  assert.equal((await ask()).status, 429);
  assert.equal(ai.calls.length, 4);
});
