// All settings come from environment variables (the .env file in development).
// Keeping them here means the rest of the code never reads process.env directly.
require('dotenv').config();

const config = {
  port: Number(process.env.PORT) || 3001,
  // 'development', 'test' or 'production'
  env: process.env.NODE_ENV || 'development',
  // Address of the website. Used for CORS and for links inside emails.
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  // How many sign-in / sign-up attempts one IP address may make per 15 minutes.
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT) || 20,
};

config.isProduction = config.env === 'production';
config.isTest = config.env === 'test';

module.exports = config;
