// Shared set-up for the automated tests.
// The tests use their OWN database file (prisma/test.db), emptied at the start,
// so they never touch your development data.
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'file:./test.db';
process.env.AUTH_RATE_LIMIT = '1000'; // the tests sign in many times

// Start every test file with a fresh, empty test database built from the migrations.
// (Only prisma/test.db is deleted — never your development database.)
const backendDir = path.join(__dirname, '..');
for (const file of ['test.db', 'test.db-journal']) {
  fs.rmSync(path.join(backendDir, 'prisma', file), { force: true });
}
execSync('npx prisma migrate deploy', { cwd: backendDir, env: process.env, stdio: 'ignore' });

const bcrypt = require('bcryptjs');
const request = require('supertest');
const app = require('../src/app');
const prisma = require('../src/db');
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

module.exports = { app, prisma, request, PASSWORD, createUser, createVenue, signIn, slot };
