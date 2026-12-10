// FushaGo back end: starts the Express server.
// Start it with: npm run dev   (then open http://localhost:3001/health)
const config = require('./config');
const app = require('./app');
const { startExpiredRequestsTimer } = require('./lib/expire-requests');
const { startRemindersTimer } = require('./lib/reminders');
const { startRecurringTimer } = require('./lib/recurring');
const { startAutoPlayedTimer } = require('./lib/auto-played');

app.listen(config.port, () => {
  console.log(`FushaGo back end running on http://localhost:${config.port}`);
  // Every minute: decline booking requests nobody answered before the start time (rule 7).
  startExpiredRequestsTimer();
  // Every minute: email players whose game starts in 3 hours (flow 2, step 1).
  startRemindersTimer();
  // Every hour: make the bookings of weekly teams for the next 14 days (flow 3, step 4).
  startRecurringTimer();
  // Every minute: games nobody marked within 24 hours count as Played (flow 3, step 7).
  startAutoPlayedTimer();
});
