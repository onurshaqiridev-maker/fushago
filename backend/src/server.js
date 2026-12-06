// FushaGo back end: starts the Express server.
// Start it with: npm run dev   (then open http://localhost:3001/health)
const config = require('./config');
const app = require('./app');

app.listen(config.port, () => {
  console.log(`FushaGo back end running on http://localhost:${config.port}`);
});
