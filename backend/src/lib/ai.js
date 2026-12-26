// Connection to the Claude AI (used by lib/game-wishes.js).
// The key comes from Admin → Settings (saved in the Setting table).
// If it isn't set there, ANTHROPIC_API_KEY from backend/.env is used.
// The key stays on the server and is never sent to the browser.
const { Anthropic } = require('@anthropic-ai/sdk');
const prisma = require('../db');
const config = require('../config');

let fakeAi = null;

// Tests put a fake AI here, so they never call (or pay for) the real one.
function setAiForTests(fake) {
  fakeAi = fake;
}

async function getAi() {
  if (fakeAi) return fakeAi;
  const saved = await prisma.setting.findUnique({ where: { key: 'ANTHROPIC_API_KEY' } });
  const apiKey = saved?.value || config.ai.apiKey;
  if (!apiKey) {
    throw new Error('No Claude API key yet. Add it in Admin → Settings (/admin).');
  }
  return new Anthropic({
    apiKey,
    timeout: config.ai.timeoutMs, // don't let a player wait for minutes
    maxRetries: 0, // trying again would double the waiting time
  });
}

module.exports = { getAi, setAiForTests };
