// Sessions and permissions.
//
// How sign-in works:
// 1. When someone signs in, we create a random token and put it in a cookie.
//    The cookie is "httpOnly", so JavaScript in the page can't read it.
// 2. The database keeps only the SHA-256 hash of that token (Session table).
// 3. On every request, loadUser() hashes the cookie and looks up the session.
// 4. Signing out deletes the session row, so the cookie stops working at once.
const prisma = require('../db');
const config = require('../config');
const { newToken, hashToken } = require('../lib/tokens');
const { HttpError, asyncHandler } = require('../lib/errors');
const { DAY_MS } = require('../lib/time');

const COOKIE_NAME = 'fushago_session';
const SESSION_DAYS = 7;

function cookieOptions() {
  return {
    httpOnly: true, // page scripts can't read it
    sameSite: 'lax', // other websites can't send it with their forms (protects against CSRF)
    secure: config.isProduction, // only over HTTPS in production
    path: '/',
  };
}

// Creates a session for the user and sets the cookie.
async function startSession(res, userId) {
  const token = newToken();
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_DAYS * DAY_MS),
    },
  });
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: SESSION_DAYS * DAY_MS });
}

// Deletes the current session and the cookie.
async function endSession(req, res) {
  const token = req.cookies[COOKIE_NAME];
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

// Runs on every /api request. Sets req.user if the cookie belongs to a valid session.
const loadUser = asyncHandler(async (req, res, next) => {
  req.user = null;
  const token = req.cookies[COOKIE_NAME];
  if (typeof token !== 'string' || token.length !== 64) return next();

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) return next();

  if (session.expiresAt <= new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return next();
  }

  req.user = session.user;
  next();
});

// Blocks the request with 401 if nobody is signed in.
function requireAuth(req, res, next) {
  if (!req.user) return next(new HttpError(401, 'Please sign in first.'));
  next();
}

// Blocks the request with 403 if the user's role is not in the list.
// Example: requireRole('OWNER', 'STAFF')
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Please sign in first.'));
    if (!roles.includes(req.user.role)) {
      return next(new HttpError(403, 'Your account is not allowed to do this.'));
    }
    next();
  };
}

// The user details we send to the front end. Never the password hash or tokens.
function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
  };
}

module.exports = {
  COOKIE_NAME,
  startSession,
  endSession,
  loadUser,
  requireAuth,
  requireRole,
  publicUser,
};
