// Logging in, using only Node's built-in "crypto" (no extra packages).
//
// Passwords: we never save the real password, only a scrambled "hash".
// Sessions: after login the browser gets a signed cookie. The signature uses
// SESSION_SECRET from .env, so nobody can make a fake cookie.
const crypto = require('crypto');
const prisma = require('./db');

const COOKIE_NAME = 'fushago_admin';
const SESSION_HOURS = 8; // the admin must log in again after 8 hours

// ---------- Passwords ----------

// 'my-password' → 'scrypt$<salt>$<hash>' (this is what goes in the database)
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

// true if the password matches the saved hash
function checkPassword(password, saved) {
  const [method, salt, hash] = String(saved).split('$');
  if (method !== 'scrypt' || !salt || !hash) return false;
  const attempt = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(attempt, Buffer.from(hash, 'hex'));
}

// ---------- Session cookie ----------

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) {
    throw new Error('SESSION_SECRET in backend/.env is missing or too short (use at least 32 characters).');
  }
  return value;
}

function sign(text) {
  return crypto.createHmac('sha256', secret()).update(text).digest('base64url');
}

// A token looks like "<data>.<signature>". The data says who is logged in and until when.
function createToken(userId) {
  const data = Buffer.from(JSON.stringify({ userId, expires: Date.now() + SESSION_HOURS * 3600 * 1000 })).toString('base64url');
  return `${data}.${sign(data)}`;
}

// Returns the userId if the token is real and not expired, otherwise null.
function readToken(token) {
  const [data, signature] = String(token || '').split('.');
  if (!data || !signature) return null;
  const expected = sign(data);
  if (signature.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  const { userId, expires } = JSON.parse(Buffer.from(data, 'base64url').toString());
  return expires > Date.now() ? userId : null;
}

// Reads one cookie from the request, e.g. "fushago_admin=abc; other=1" → "abc"
function getCookie(req, name) {
  const cookies = (req.headers.cookie || '').split(';').map((c) => c.trim());
  const found = cookies.find((c) => c.startsWith(`${name}=`));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

function setSessionCookie(res, userId) {
  res.cookie(COOKIE_NAME, createToken(userId), {
    httpOnly: true, // JavaScript in the page can't read it (safer)
    sameSite: 'strict', // other websites can't use it
    secure: process.env.NODE_ENV === 'production', // HTTPS only on the real website
    path: '/api',
    maxAge: SESSION_HOURS * 3600 * 1000,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/api' });
}

// ---------- Protecting admin pages ----------

// Put this in front of any admin route. It answers 401 unless an ADMIN is logged in.
async function requireAdmin(req, res, next) {
  try {
    const userId = readToken(getCookie(req, COOKIE_NAME));
    const user = userId ? await prisma.user.findUnique({ where: { id: userId } }) : null;
    if (!user || user.role !== 'ADMIN') {
      return res.status(401).json({ error: 'Please log in as admin.' });
    }
    req.user = user; // the route can now use req.user
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = { hashPassword, checkPassword, setSessionCookie, clearSessionCookie, requireAdmin };
