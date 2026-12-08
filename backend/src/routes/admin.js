// Admin → Settings: the Claude API key for AI features.
// Only ADMIN accounts get here (app.js puts requireRole('ADMIN') in front).
// The full key is never sent back to the browser, only a short preview.
const express = require('express');
const prisma = require('../db');
const { HttpError, asyncHandler } = require('../lib/errors');

const router = express.Router();
const CLAUDE_KEY = 'ANTHROPIC_API_KEY';

// 'sk-ant-api03-abcdef...wxyz' → 'sk-ant-…wxyz'
function hideKey(key) {
  return `${key.slice(0, 7)}…${key.slice(-4)}`;
}

function keyInfo(saved) {
  return saved ? { isSet: true, preview: hideKey(saved.value), updatedAt: saved.updatedAt } : { isSet: false };
}

// GET /api/admin/settings → { claudeKey: { isSet, preview, updatedAt } }
router.get('/settings', asyncHandler(async (req, res) => {
  const saved = await prisma.setting.findUnique({ where: { key: CLAUDE_KEY } });
  res.json({ claudeKey: keyInfo(saved) });
}));

// PUT /api/admin/settings/claude-key  { "apiKey": "sk-ant-..." }
router.put('/settings/claude-key', asyncHandler(async (req, res) => {
  const apiKey = typeof req.body.apiKey === 'string' ? req.body.apiKey.trim() : '';
  if (!apiKey.startsWith('sk-ant-') || apiKey.length < 20 || apiKey.length > 300 || /\s/.test(apiKey)) {
    throw new HttpError(400, 'This doesn’t look like a Claude API key. It should start with "sk-ant-".');
  }
  const saved = await prisma.setting.upsert({
    where: { key: CLAUDE_KEY },
    update: { value: apiKey },
    create: { key: CLAUDE_KEY, value: apiKey },
  });
  res.json({ claudeKey: keyInfo(saved) });
}));

module.exports = router;
