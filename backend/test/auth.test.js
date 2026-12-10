// Tests for sign-up, sign-in, sign-out and permissions.
// Run with: npm test
const { test, describe, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, prisma, request, PASSWORD, createUser, createVenue, signIn } = require('./helpers');
const { outbox } = require('../src/lib/mailer');

after(() => prisma.$disconnect());

// ★ Required test 2: requests without sign-in are rejected.
describe('requests without sign-in are rejected', () => {
  const protectedRoutes = [
    ['get', '/api/auth/me'],
    ['post', '/api/auth/logout'],
    ['post', '/api/auth/resend-verification'],
    ['post', '/api/bookings'],
    ['get', '/api/bookings/mine'],
    ['get', '/api/bookings/1'],
    ['get', '/api/manage/bookings'],
    ['get', '/api/manage/requests'],
    ['post', '/api/manage/bookings/1/approve'],
    ['post', '/api/manage/bookings/1/decline'],
    ['get', '/api/admin/settings'],
    ['put', '/api/admin/settings/claude-key'],
    ['get', '/api/admin/venues'],
    ['post', '/api/admin/venues/1/approve'],
    ['get', '/api/owner/venues'],
    ['post', '/api/owner/venues'],
    ['put', '/api/owner/venues/1/hours'],
    ['post', '/api/owner/pitches/1/recurring'],
    ['post', '/api/owner/pitches/1/blocks'],
    ['post', '/api/manage/bookings/1/played'],
    ['post', '/api/manage/bookings/1/no-show'],
    ['post', '/api/bookings/1/cancel'],
    ['post', '/api/manage/bookings/1/cancel'],
    ['get', '/api/some-new-route'], // protected by default, even if it doesn't exist yet
  ];

  for (const [method, url] of protectedRoutes) {
    test(`${method.toUpperCase()} ${url} → 401`, async () => {
      const res = await request(app)[method](url).set('Content-Type', 'application/json').send({});
      assert.equal(res.status, 401);
      assert.equal(res.body.error, 'Please sign in first.');
    });
  }

  test('a made-up session cookie → 401', async () => {
    const res = await request(app).get('/api/bookings/mine').set('Cookie', `fushago_session=${'a'.repeat(64)}`);
    assert.equal(res.status, 401);
  });

  test('a booking attempt without sign-in saves nothing', async () => {
    const { pitch } = await createVenue();
    const before = await prisma.booking.count();
    await request(app).post('/api/bookings').send({ pitchId: pitch.id, startsAt: new Date().toISOString() });
    assert.equal(await prisma.booking.count(), before);
  });

  test('public routes still work without sign-in', async () => {
    assert.equal((await request(app).get('/health')).status, 200);
    assert.equal((await request(app).get('/api/cities')).status, 200);
  });
});

describe('sign-up', () => {
  test('creates a PLAYER, even if the request asks for ADMIN', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Sneaky',
      email: 'sneaky@test.local',
      phone: '+383 44 123 456',
      password: 'long-enough-password',
      role: 'ADMIN',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, 'PLAYER');
    const saved = await prisma.user.findUnique({ where: { email: 'sneaky@test.local' } });
    assert.equal(saved.role, 'PLAYER');
  });

  test('stores a bcrypt hash, never the plain password', async () => {
    const saved = await prisma.user.findUnique({ where: { email: 'sneaky@test.local' } });
    assert.notEqual(saved.passwordHash, 'long-enough-password');
    assert.match(saved.passwordHash, /^\$2[aby]\$12\$/);
  });

  test('the same email twice → 409 (also with different capital letters)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Again',
      email: 'SNEAKY@test.local',
      phone: '+383 44 123 456',
      password: 'long-enough-password',
    });
    assert.equal(res.status, 409);
  });

  test('bad input → 400 with a clear message', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'A', email: 'x', phone: '1', password: 'short' });
    assert.equal(res.status, 400);
    assert.ok(res.body.error);
  });

  test('email confirmation link works once', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Ana', email: 'ana@test.local', phone: '+383 44 555 666', password: 'long-enough-password',
    });
    assert.equal((await agent.get('/api/auth/me')).body.user.emailVerified, false);

    const email = outbox.findLast((m) => m.to === 'ana@test.local');
    const token = email.text.match(/token=([a-f0-9]{64})/)[1];
    assert.equal((await request(app).post('/api/auth/verify-email').send({ token })).status, 200);
    assert.equal((await agent.get('/api/auth/me')).body.user.emailVerified, true);
    assert.equal((await request(app).post('/api/auth/verify-email').send({ token })).status, 400);
  });
});

describe('sign-in and sign-out', () => {
  test('wrong password and unknown email give the same answer', async () => {
    const user = await createUser();
    const wrongPassword = await request(app).post('/api/auth/login').send({ email: user.email, password: 'wrong-password' });
    const unknownEmail = await request(app).post('/api/auth/login').send({ email: 'nobody@test.local', password: PASSWORD });
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.equal(wrongPassword.body.error, unknownEmail.body.error);
  });

  test('the session cookie is httpOnly and SameSite=Lax', async () => {
    const user = await createUser();
    const res = await request(app).post('/api/auth/login').send({ email: user.email, password: PASSWORD });
    const cookie = res.headers['set-cookie'][0];
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
  });

  test('after sign-out the old cookie no longer works', async () => {
    const user = await createUser();
    const agent = await signIn(user);
    assert.equal((await agent.get('/api/auth/me')).status, 200);
    assert.equal((await agent.post('/api/auth/logout').set('Content-Type', 'application/json')).status, 204);
    assert.equal((await agent.get('/api/auth/me')).status, 401);
    assert.equal(await prisma.session.count({ where: { userId: user.id } }), 0);
  });

  test('a form post from another website (not JSON) is refused', async () => {
    const agent = await signIn(await createUser());
    const res = await agent.post('/api/bookings').type('form').send({ pitchId: 1 });
    assert.equal(res.status, 415);
  });
});

describe('wrong role → 403', () => {
  test('owner, staff and admin cannot book', async () => {
    const { pitch } = await createVenue();
    for (const role of ['OWNER', 'STAFF', 'ADMIN']) {
      const agent = await signIn(await createUser({ role }));
      const res = await agent.post('/api/bookings').send({ pitchId: pitch.id, startsAt: new Date().toISOString() });
      assert.equal(res.status, 403, role);
    }
  });

  test('a player cannot open the venue bookings', async () => {
    const agent = await signIn(await createUser());
    assert.equal((await agent.get('/api/manage/bookings')).status, 403);
  });
});
