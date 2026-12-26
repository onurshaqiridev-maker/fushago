// Shared set-up for the automated tests.
// Every test file gets its OWN empty database and photo folder, so the tests never
// touch your development data, and the files can run at the same time (faster).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const backendDir = path.join(__dirname, '..');
const databaseName = `test-${process.pid}.db`; // e.g. backend/prisma/test-1234.db
const uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fushago-photos-'));

process.env.NODE_ENV = 'test'; // nothing is really emailed, and the AI is a fake
process.env.DATABASE_URL = `file:./${databaseName}`;
process.env.UPLOADS_DIR = uploadsDir;
process.env.AUTH_RATE_LIMIT = '1000'; // the tests sign in many times
process.env.MAIL_TEST_TO = '';
process.env.ANTHROPIC_API_KEY = ''; // never use a real key from .env in tests

// Builds the empty test database from the migrations; deletes it when the tests end.
execSync('npx prisma migrate deploy', { cwd: backendDir, env: process.env, stdio: 'ignore' });
process.on('exit', () => {
  for (const file of [databaseName, `${databaseName}-journal`]) fs.rmSync(path.join(backendDir, 'prisma', file), { force: true });
  fs.rmSync(uploadsDir, { recursive: true, force: true });
});

const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/db');
const { setAiForTests } = require('../src/lib/ai');
const { todayLocal, addDays, localToUtc } = require('../src/lib/time');

const PASSWORD = 'Password123!';
const passwordHash = bcrypt.hashSync(PASSWORD, 4); // low cost = fast tests
let counter = 0;

async function createUser({ role = 'PLAYER', verified = true } = {}) {
  counter += 1;
  return prisma.user.create({
    data: {
      name: `${role} ${counter}`,
      email: `${role.toLowerCase()}${counter}-${Date.now()}@test.local`,
      phone: '+383 44 000 000',
      passwordHash,
      role,
      emailVerifiedAt: verified ? new Date() : null,
    },
  });
}

// A venue open every day 00–24 with one pitch (€25, €30 from 20:00).
async function createVenue({ ownerId, status = 'APPROVED', subscriptionStatus = 'ACTIVE', city = 'Testville' } = {}) {
  if (!ownerId) ownerId = (await createUser({ role: 'OWNER' })).id;
  const venue = await prisma.venue.create({
    data: {
      ownerId,
      name: `Venue ${++counter}`,
      city,
      address: 'Test street 1',
      phone: '+383 44 000 000',
      status,
      subscriptionStatus,
      openingHours: { create: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, openHour: 0, closeHour: 24 })) },
      pitches: { create: [{ name: 'Pitch 1', priceCents: 2500, peakPriceCents: 3000, peakFromHour: 20 }] },
    },
    include: { pitches: true },
  });
  return { venue, pitch: venue.pitches[0] };
}

// A signed-in "browser" for this user (supertest keeps the cookie between requests).
async function signIn(user) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email: user.email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`Sign-in failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

// The start of a slot: `daysAhead` days from today at `hour` local time.
function slot(daysAhead, hour) {
  return localToUtc(addDays(todayLocal(), daysAhead), hour);
}

// The smallest possible PNG picture (1 pixel), for photo tests.
const PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// What the AI answers for "any time, anywhere". Change only what a test needs.
function wish(changes = {}) {
  return {
    isAboutPlaying: true, city: 'ANY', dateFrom: todayLocal(), dateTo: addDays(todayLocal(), 14),
    fromHour: 0, untilHour: 23, surface: 'ANY', maxPriceEuro: 0, ...changes,
  };
}

// Puts a fake AI in place of Claude. `answer` = what it "understood", or an Error to throw.
// `calls` remembers every question it got.
function fakeAi(answer, { stop_reason = 'end_turn' } = {}) {
  const calls = [];
  const parse = async (question) => {
    calls.push(question);
    if (answer instanceof Error) throw answer;
    return { stop_reason, parsed_output: answer };
  };
  setAiForTests({ beta: { messages: { parse } } });
  return { calls };
}

// Every endpoint the app really has, e.g. ["GET /health", "POST /api/bookings", …].
function listRoutes(stack = app._router.stack, prefix = '') {
  return stack.flatMap((layer) => {
    if (layer.route) {
      const path = (prefix + layer.route.path).replace(/\/$/, '');
      return Object.keys(layer.route.methods).map((method) => `${method.toUpperCase()} ${path}`);
    }
    if (layer.name !== 'router') return []; // a middleware, not a group of routes
    const mountedAt = layer.regexp.source.replace('^', '').replace('\\/?(?=\\/|$)', '').replaceAll('\\/', '/');
    return listRoutes(layer.handle.stack, prefix + mountedAt);
  });
}

module.exports = {
  app, prisma, request, PASSWORD, PHOTO, createUser, createVenue, signIn, slot, wish, fakeAi, listRoutes,
};
