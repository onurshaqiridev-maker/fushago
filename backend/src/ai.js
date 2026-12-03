// One shared connection to the Claude AI (like db.js is for the database).
// The secret key is read from ANTHROPIC_API_KEY in backend/.env.
// It stays on the server and must never be put in the frontend.
// Nothing uses this yet. Later: const ai = require('./ai');
const { Anthropic } = require('@anthropic-ai/sdk');

const ai = new Anthropic();

module.exports = ai;
