// Admin pages: log in / log out, and Settings (the Claude API key).
// Only users with role ADMIN can log in here.
const express = require('express');
const prisma = require('../db');
const { checkPassword, setSessionCookie, clearSessionCookie, requireAdmin } = require('../auth');

const router = express.Router();
const safe = (handler) => (req, res, next) => handler(req, res).catch(next);

// ---------- Stop password guessing: max 5 wrong tries per 15 minutes per computer ----------
const MAX_TRIES = 5;
const WAIT_MS = 15 * 60 * 1000;
const failedTries = new Map(); // ip → { count, resetAt }

function tooManyTries(ip) {
  const entry = failedTries.get(ip);
  return entry && entry.resetAt > Date.now() && entry.count >= MAX_TRIES;
}

function rememberFailedTry(ip) {
  const entry = failedTries.get(ip);
  if (!entry || entry.resetAt < Date.now()) failedTries.set(ip, { count: 1, resetAt: Date.now() + WAIT_MS });
  else entry.count += 1;
}

// POST /api/admin/login  { email, password }
router.post('/login', safe(async (req, res) => {
  if (tooManyTries(req.ip)) {
    return res.status(429).json({ error: 'TOO_MANY_TRIES' });
  }

  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = await prisma.user.findUnique({ where: { email } });

  // Same answer for "no such user" and "wrong password", so nobody can guess emails.
  if (!user || user.role !== 'ADMIN' || !checkPassword(password, user.passwordHash)) {
    rememberFailedTry(req.ip);
    return res.status(401).json({ error: 'WRONG_LOGIN' });
  }

  failedTries.delete(req.ip);
  setSessionCookie(res, user.id);
  res.json({ name: user.name, email: user.email });
}));

// POST /api/admin/logout
router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// GET /api/admin/me → who is logged in (401 if nobody)
router.get('/me', requireAdmin, (req, res) => {
  res.json({ name: req.user.name, email: req.user.email });
});

// ---------- Settings: Claude API key ----------
const CLAUDE_KEY = 'ANTHROPIC_API_KEY';

// 'sk-ant-api03-abcdef...wxyz' → 'sk-ant-…wxyz' (we never send the full key back)
function hideKey(key) {
  return `${key.slice(0, 7)}…${key.slice(-4)}`;
}

// GET /api/admin/settings → is the Claude key saved? (only a hidden preview)
router.get('/settings', requireAdmin, safe(async (req, res) => {
  const saved = await prisma.setting.findUnique({ where: { key: CLAUDE_KEY } });
  res.json({
    claudeKey: saved
      ? { isSet: true, preview: hideKey(saved.value), updatedAt: saved.updatedAt }
      : { isSet: false },
  });
}));

// PUT /api/admin/settings/claude-key  { apiKey }
router.put('/settings/claude-key', requireAdmin, safe(async (req, res) => {
  const apiKey = String(req.body.apiKey || '').trim();
  if (!apiKey.startsWith('sk-ant-') || apiKey.length < 20) {
    return res.status(400).json({ error: 'BAD_KEY' });
  }
  const saved = await prisma.setting.upsert({
    where: { key: CLAUDE_KEY },
    update: { value: apiKey },
    create: { key: CLAUDE_KEY, value: apiKey },
  });
  res.json({ claudeKey: { isSet: true, preview: hideKey(saved.value), updatedAt: saved.updatedAt } });
}));

module.exports = router;
