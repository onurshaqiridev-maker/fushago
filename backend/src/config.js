// All settings come from environment variables (the .env file in development).
// Keeping them here means the rest of the code never reads process.env directly.
const path = require('path');
require('dotenv').config({ quiet: true });

const env = process.env.NODE_ENV || 'development'; // 'development', 'test' or 'production'

const config = {
  port: Number(process.env.PORT) || 3001,
  env,
  isProduction: env === 'production',
  isTest: env === 'test',
  // Address of the website. Used for CORS and for links inside emails.
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  // How many sign-in / sign-up attempts one IP address may make per 15 minutes.
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT) || 20,

  // Email (see docs/integrations.md). Without settings, emails go to the test
  // inbox on your own computer: npm run inbox → http://localhost:1080
  mail: {
    host: process.env.SMTP_HOST || (env === 'production' ? '' : 'localhost'),
    port: Number(process.env.SMTP_PORT) || (process.env.SMTP_HOST ? 587 : 1025),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'FushaGo <hello@fushago.test>',
    // If set, EVERY email goes to this address instead of the real person.
    testTo: process.env.MAIL_TEST_TO || '',
  },

  // AI (see docs/integrations.md)
  ai: {
    apiKey: process.env.ANTHROPIC_API_KEY || '', // the key saved in Admin → Settings wins
    model: process.env.AI_MODEL || 'claude-opus-5-6',
    timeoutMs: Number(process.env.AI_TIMEOUT_MS) || 10_000, // stop waiting after 10 seconds
    questionsPerHour: Number(process.env.AI_RATE_LIMIT) || 20, // per player
  },

  // Folder for venue photos (kept out of git).
  uploadsDir: process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads'),
};

module.exports = config;
