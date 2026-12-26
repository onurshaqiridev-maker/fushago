// Builds the Express app (all routes and security settings).
// server.js starts it; the tests use it directly without opening a port.
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const prisma = require('./db');
const config = require('./config');
const { HttpError } = require('./lib/errors');
const { loadUser, requireAuth, requireRole } = require('./middleware/auth');
const auth = require('./routes/auth');
const venueRoutes = require('./routes/venues');
const bookingRoutes = require('./routes/bookings');
const manageRoutes = require('./routes/manage');
const adminRoutes = require('./routes/admin');
const ownerRoutes = require('./routes/owner');
const aiRoutes = require('./routes/ai');

const app = express();

// Only our own website may call the API from a browser, with cookies.
app.use(cors({ origin: config.frontendUrl, credentials: true }));
// Read JSON bodies. Only the venue-photo address may receive a big one (a photo as text).
app.use(/^\/api\/owner\/venues\/\d+\/photos$/, express.json({ limit: '1500kb' }));
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser()); // read cookies into req.cookies

// Health check: answers "ok" if the server runs and the database answers.
app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    res.status(500).json({ status: 'error', database: 'not connected' });
  }
});

// Requests that change data must send JSON. A form on another website can't
// send JSON to us without the browser asking our permission first (CORS),
// so this is an extra protection against CSRF.
app.use('/api', (req, res, next) => {
  const contentType = req.headers['content-type'] || '';
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !contentType.startsWith('application/json')) {
    return next(new HttpError(415, 'Please send JSON (Content-Type: application/json).'));
  }
  next();
});

// Find out who is signed in (sets req.user, or null).
app.use('/api', loadUser);

// ---------- 1. Public routes: listed one by one ----------
app.use('/api/auth', auth.publicRouter); // register, register-owner, login, verify-email
app.use('/api', venueRoutes); // cities, venues, slots, photos (visitors may browse)

// ---------- 2. Everything below needs a signed-in user ----------
// New routes added after this line are protected automatically.
app.use('/api', requireAuth);

app.use('/api/auth', auth.privateRouter); // me, logout, resend-verification
app.use('/api/bookings', requireRole('PLAYER'), bookingRoutes);
app.use('/api/ai', requireRole('PLAYER'), aiRoutes); // "Describe your game"
app.use('/api/manage', requireRole('OWNER', 'STAFF', 'ADMIN'), manageRoutes);
app.use('/api/owner', requireRole('OWNER'), ownerRoutes); // set up venues, photos, pitches, hours, weekly bookings, blocks
app.use('/api/admin', requireRole('ADMIN'), adminRoutes); // Settings (Claude API key), approve venues

// While developing: someone opened the back end (port 3001) in the browser by
// mistake. It has no pages, so send them to the same page on the website (5173).
if (!config.isProduction && !config.isTest) {
  app.get(/^\/(?!api\/).*/, (req, res) => {
    const host = req.get('x-forwarded-host') || req.get('host'); // e.g. localhost:3001
    const websiteHost = host.replace(':3001', ':5173').replace('-3001.', '-5173.');
    const protocol = req.get('x-forwarded-proto') || req.protocol;
    res.redirect(`${protocol}://${websiteHost}${req.originalUrl}`);
  });
}

// Unknown address
app.use((req, res, next) => next(new HttpError(404, 'Not found.')));

// Turns every error into { "error": "message" } with the right status code.
// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'The request body is not valid JSON.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'The request is too large.' });
  }
  console.error(error);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

module.exports = app;
