// Connection to the Claude AI. Nothing uses it yet.
// The key comes from Admin → Settings (saved in the Setting table).
// If it isn't set there, ANTHROPIC_API_KEY from backend/.env is used.
// The key stays on the server and is never sent to the browser.
//
// Later, inside an async route:  const ai = await getAi();
const { Anthropic } = require('@anthropic-ai/sdk');
const prisma = require('../db');

async function getAi() {
  const saved = await prisma.setting.findUnique({ where: { key: 'ANTHROPIC_API_KEY' } });
  const apiKey = saved?.value || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error('No Claude API key yet. Add it in Admin → Settings (/admin).');
  }
  return new Anthropic({ apiKey });
}

module.exports = { getAi };
