// Sends emails with SMTP, the standard way every mail service understands
// (Brevo, Resend, Gmail …). The settings are in backend/.env, see docs/integrations.md.
//
// - Development: goes to the test inbox on your computer (http://localhost:1080).
//   If the inbox is not running, the email is printed in this terminal instead.
// - Tests: nothing is sent. Emails are only kept in `outbox`, so a test can read them.
const nodemailer = require('nodemailer');
const config = require('../config');

const outbox = []; // only used by the tests
let transport = null; // the connection to the mail service, made the first time we need it

function getTransport() {
  if (!transport && !config.isTest && config.mail.host) {
    const { host, port, user, pass } = config.mail;
    transport = nodemailer.createTransport({
      host,
      port,
      secure: port === 465, // port 465 = encrypted from the start; 587 switches to encrypted
      auth: user ? { user, pass } : undefined,
      connectionTimeout: 10_000, // don't wait for minutes if the service is down
      greetingTimeout: 10_000,
    });
  }
  return transport;
}

// Tests use this to put a fake mail service in place of the real one (null = none).
function setTransportForTests(fake) {
  transport = fake;
}

// Hands the email to the mail service. Resolves to true if it was accepted.
// It never throws: a broken mail service must not break a sign-up or a booking.
async function deliver({ to, subject, text, html }) {
  try {
    const service = getTransport();
    if (!service) {
      if (config.isTest) return false;
      throw new Error('no mail service is set (SMTP_HOST)');
    }
    await service.sendMail({
      from: config.mail.from,
      to: config.mail.testTo || to,
      subject: config.mail.testTo ? `[for ${to}] ${subject}` : subject,
      text,
      html,
    });
    return true;
  } catch (error) {
    if (!config.isTest) console.error(`📧 Email "${subject}" was not sent: ${error.message}`);
    // Only on your own computer: print it, so you can still copy the link.
    // Never in production, because emails contain private links.
    if (config.env === 'development') console.log(`\n--- To: ${to}\n${text}\n---\n`);
    return false;
  }
}

// Sends in the background: the user's request does not wait for the mail service,
// so sign-up and booking stay fast. (`sending` lets a test wait for the result.)
async function sendEmail(email) {
  if (config.isTest) outbox.push(email);
  return { sending: deliver(email) };
}

module.exports = { sendEmail, setTransportForTests, outbox };
