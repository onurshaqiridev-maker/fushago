// Tests for Admin → Settings (the Claude API key).
// Run with: npm test
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, prisma, request, createUser, signIn } = require('./helpers');
const { getAi } = require('../src/lib/ai');

after(() => prisma.$disconnect());

const KEY = 'sk-ant-api03-TESTONLY-abcdefghij-1234';

test('without sign-in → 401', async () => {
  const res = await request(app).get('/api/admin/settings');
  assert.equal(res.status, 401);
});

test('players, owners and staff are not allowed → 403', async () => {
  for (const role of ['PLAYER', 'OWNER', 'STAFF']) {
    const agent = await signIn(await createUser({ role }));
    const read = await agent.get('/api/admin/settings');
    const write = await agent.put('/api/admin/settings/claude-key').send({ apiKey: KEY });
    assert.equal(read.status, 403, role);
    assert.equal(write.status, 403, role);
  }
  assert.equal(await prisma.setting.count(), 0); // nothing was saved
});

test('admin: no key at first', async () => {
  const agent = await signIn(await createUser({ role: 'ADMIN' }));
  const res = await agent.get('/api/admin/settings');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { claudeKey: { isSet: false } });
});

test('admin: a wrong key is refused', async () => {
  const agent = await signIn(await createUser({ role: 'ADMIN' }));
  for (const apiKey of ['', 'hello', 'sk-ant-short', 'sk-ant-has spaces-in-it-123456', 123]) {
    const res = await agent.put('/api/admin/settings/claude-key').send({ apiKey });
    assert.equal(res.status, 400, String(apiKey));
  }
});

test('admin: saves the key, and only a preview is ever sent back', async () => {
  const agent = await signIn(await createUser({ role: 'ADMIN' }));

  const saved = await agent.put('/api/admin/settings/claude-key').send({ apiKey: `  ${KEY}  ` });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.claudeKey.preview, 'sk-ant-…1234');
  assert.ok(!JSON.stringify(saved.body).includes(KEY));

  const read = await agent.get('/api/admin/settings');
  assert.equal(read.body.claudeKey.isSet, true);
  assert.ok(!JSON.stringify(read.body).includes(KEY));

  // The server keeps the full key (spaces trimmed), and getAi() uses it.
  const row = await prisma.setting.findUnique({ where: { key: 'ANTHROPIC_API_KEY' } });
  assert.equal(row.value, KEY);
  const ai = await getAi();
  assert.equal(ai.apiKey, KEY);
});

test('admin: saving again replaces the key', async () => {
  const agent = await signIn(await createUser({ role: 'ADMIN' }));
  const res = await agent.put('/api/admin/settings/claude-key').send({ apiKey: 'sk-ant-api03-SECONDKEY-zzzzzzzz-9999' });
  assert.equal(res.body.claudeKey.preview, 'sk-ant-…9999');
  assert.equal(await prisma.setting.count(), 1);
});
