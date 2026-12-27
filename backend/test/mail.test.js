// Tests for sending emails. A fake mail service is used, so no real email is sent.
const { test, describe, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { app, prisma, request, PASSWORD, createUser } = require('./helpers');
const config = require('../src/config');
const { sendEmail, setTransportForTests } = require('../src/lib/mailer');
const { emailWelcome } = require('../src/lib/emails');
const { emailLayout } = require('../src/lib/email-layout');

// A fake mail service that remembers what it was asked to send.
function fakeService(answer = async () => {}) {
  const sent = [];
  setTransportForTests({ sendMail: (mail) => { sent.push(mail); return answer(); } });
  return sent;
}
afterEach(() => { setTransportForTests(null); config.mail.testTo = ''; });
after(() => prisma.$disconnect());

const mail = { to: 'ana@test.local', subject: 'Hello', text: 'Hi', html: '<p>Hi</p>' };

describe('mailer', () => {
  test('hands the email to the mail service', async () => {
    const sent = fakeService();
    assert.equal(await (await sendEmail(mail)).sending, true);
    assert.equal(sent[0].to, 'ana@test.local');
    assert.equal(sent[0].from, config.mail.from);
    assert.equal(sent[0].html, '<p>Hi</p>');
  });

  test('MAIL_TEST_TO sends everything to one test address', async () => {
    const sent = fakeService();
    config.mail.testTo = 'me@test.local';
    await (await sendEmail(mail)).sending;
    assert.equal(sent[0].to, 'me@test.local');
    assert.equal(sent[0].subject, '[for ana@test.local] Hello');
  });

  test('a broken mail service does not break the sign-up', async () => {
    const sent = fakeService(async () => { throw new Error('mail service is down'); });
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'Ana', email: 'ana2@test.local', phone: '+383 44 123 456', password: PASSWORD });
    assert.equal(res.status, 201);
    assert.equal(sent.length, 1);
  });

  test('a slow mail service does not make the player wait', async () => {
    fakeService(() => new Promise(() => {})); // never answers
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'Ana', email: 'ana3@test.local', phone: '+383 44 123 456', password: PASSWORD });
    assert.equal(res.status, 201);
  });
});

describe('what the emails look like', () => {
  test('the welcome email has the link in both versions', async () => {
    const sent = fakeService();
    const user = await createUser();
    await (await emailWelcome(user, 'http://localhost:5173/verify-email?token=abc', 2)).sending;
    assert.ok(sent[0].subject.includes('Welcome'));
    for (const version of [sent[0].text, sent[0].html]) {
      assert.ok(version.includes('verify-email?token=abc') && version.includes(user.name));
    }
  });

  test('text typed by users can not become HTML', () => {
    const { html } = emailLayout({ title: '<b>x</b>', lines: ['<img src=x onerror=alert(1)>'], facts: [['Reason', '"><script>']] });
    assert.ok(!html.includes('<img') && !html.includes('<script') && !html.includes('<b>'));
  });
});
