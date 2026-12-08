// FushaGo back end: an Express server.
// Start it with: npm run dev   (then open http://localhost:3001/health)
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const prisma = require('./db');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors()); // lets the front end (another port) call this server
app.use(express.json()); // lets us read JSON sent by the front end

// Health check: answers "ok" if the server runs and the database answers.
app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    res.status(500).json({ status: 'error', database: 'not connected' });
  }
});

// Public API for browsing venues and free slots (see src/routes/venues.js)
app.use('/api', require('./routes/venues'));

// Admin: log in and Settings (see src/routes/admin.js)
app.use('/api/admin', require('./routes/admin'));

// Opened the back end (port 3001) in the browser by mistake? It has no pages,
// so send the visitor to the same page on the website (port 5173) instead.
// Only while developing; works on your computer and in GitHub Codespaces.
if (process.env.NODE_ENV !== 'production') {
  app.get(/^\/(?!api\/).*/, (req, res) => {
    const host = req.get('x-forwarded-host') || req.get('host'); // e.g. localhost:3001
    const websiteHost = host.replace(':3001', ':5173').replace('-3001.', '-5173.');
    const protocol = req.get('x-forwarded-proto') || req.protocol;
    res.redirect(`${protocol}://${websiteHost}${req.originalUrl}`);
  });
}

app.listen(PORT, () => {
  // No clickable link here on purpose: the website is on port 5173, not this one.
  console.log(`FushaGo back end ready (port ${PORT}). The website is http://localhost:5173`);
});
