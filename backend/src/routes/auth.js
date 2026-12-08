// Sign up, sign in, sign out, confirm email.
const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const prisma = require('../db');
const config = require('../config');
const { HttpError, asyncHandler } = require('../lib/errors');
const { newToken, hashToken } = require('../lib/tokens');
const { sendEmail } = require('../lib/mailer');
const { DAY_MS } = require('../lib/time');
const v = require('../lib/validate');
const { startSession, endSession, publicUser } = require('../middleware/auth');

// bcrypt "cost": how slow hashing is on purpose. 12 is a good balance today.
const BCRYPT_COST = 12;
const VERIFY_LINK_DAYS = 2;

// A real bcrypt hash of a random password. When the email doesn't exist we still
// compare against it, so the answer takes the same time and attackers can't
// tell which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync(newToken(), BCRYPT_COST);

// Limits sign-in / sign-up attempts per IP address (slows down password guessing).
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.authRateLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
});

// Creates a new confirm-email token, saves its hash, and emails the link.
async function sendVerificationEmail(user) {
  const token = newToken();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerifyTokenHash: hashToken(token),
      emailVerifyExpiresAt: new Date(Date.now() + VERIFY_LINK_DAYS * DAY_MS),
    },
  });
  const link = `${config.frontendUrl}/verify-email?token=${token}`;
  await sendEmail({
    to: user.email,
    subject: 'Confirm your email for FushaGo',
    text: `Hi ${user.name},\n\nConfirm your email to start booking pitches:\n${link}\n\nThe link works for ${VERIFY_LINK_DAYS} days.`,
  });
}

// ---------- Public routes (no sign-in needed) ----------
const publicRouter = express.Router();

// Creates an account with a FIXED role. The role never comes from the request,
// so nobody can make themselves an ADMIN.
async function createAccount(req, res, role) {
  const body = req.body || {};
  const name = v.requireText(body.name, 'Name', { min: 2, max: 80 });
  const email = v.requireEmail(body.email);
  const phone = v.requirePhone(body.phone);
  const password = v.requirePassword(body.password);

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new HttpError(409, 'An account with this email already exists. Try signing in.');

  let user;
  try {
    user = await prisma.user.create({
      data: { name, email, phone, passwordHash: await bcrypt.hash(password, BCRYPT_COST), role },
    });
  } catch (error) {
    // Two sign-ups with the same email at the same moment: the database's unique rule stops the second.
    if (error.code === 'P2002') throw new HttpError(409, 'An account with this email already exists. Try signing in.');
    throw error;
  }

  await sendVerificationEmail(user);
  await startSession(res, user.id); // signed in straight away
  res.status(201).json({ user: publicUser(user) });
}

// POST /api/auth/register  { name, email, phone, password }
// We never read body.role: everyone who signs up here is a PLAYER.
publicRouter.post('/register', authLimiter, asyncHandler((req, res) => createAccount(req, res, 'PLAYER')));

// POST /api/auth/register-owner  { name, email, phone, password }   (flow 3, step 1)
// Always creates a venue OWNER. An owner's venue stays hidden until an admin approves it,
// so signing up as an owner gives no power over anyone else's data.
publicRouter.post('/register-owner', authLimiter, asyncHandler((req, res) => createAccount(req, res, 'OWNER')));

// POST /api/auth/login  { email, password }
publicRouter.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const body = req.body || {};
    if (typeof body.email !== 'string' || typeof body.password !== 'string' || !body.email || !body.password) {
      throw new HttpError(400, 'Email and password are required.');
    }
    const email = body.email.trim().toLowerCase();

    const user = await prisma.user.findUnique({ where: { email } });
    const passwordOk = await bcrypt.compare(body.password, user ? user.passwordHash : DUMMY_HASH);
    // Same message for "no such email" and "wrong password".
    if (!user || !passwordOk) throw new HttpError(401, 'Email or password is wrong.');

    await startSession(res, user.id);
    res.json({ user: publicUser(user) });
  }),
);

// POST /api/auth/verify-email  { token }   (the token comes from the email link)
publicRouter.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const token = (req.body || {}).token;
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) {
      throw new HttpError(400, 'This link is not valid. Ask for a new one.');
    }
    const user = await prisma.user.findUnique({ where: { emailVerifyTokenHash: hashToken(token) } });
    if (!user || !user.emailVerifyExpiresAt || user.emailVerifyExpiresAt <= new Date()) {
      throw new HttpError(400, 'This link is not valid or has expired. Ask for a new one.');
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: new Date(), emailVerifyTokenHash: null, emailVerifyExpiresAt: null },
    });
    res.json({ message: 'Email confirmed. You can book now!' });
  }),
);

// ---------- Routes for signed-in users (any role) ----------
const privateRouter = express.Router();

// GET /api/auth/me
privateRouter.get('/me', (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// POST /api/auth/logout
privateRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await endSession(req, res);
    res.status(204).end();
  }),
);

// POST /api/auth/resend-verification
privateRouter.post(
  '/resend-verification',
  authLimiter,
  asyncHandler(async (req, res) => {
    if (req.user.emailVerifiedAt) {
      return res.json({ message: 'Your email is already confirmed.' });
    }
    await sendVerificationEmail(req.user);
    res.json({ message: 'We sent you a new link. Check your email.' });
  }),
);

module.exports = { publicRouter, privateRouter };
