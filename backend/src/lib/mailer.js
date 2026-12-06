// Sends emails.
// Version 1 has no email service yet, so in development the email is printed
// in the back-end terminal (copy the link from there). In tests it is kept in
// `outbox` so a test can read it. A real service (e.g. Resend) can be added here later.
const config = require('../config');

const outbox = [];

async function sendEmail({ to, subject, text }) {
  outbox.push({ to, subject, text });
  if (config.isTest) return;

  console.log('\n📧 ---------- EMAIL (not really sent in development) ----------');
  console.log(`To:      ${to}`);
  console.log(`Subject: ${subject}`);
  console.log('');
  console.log(text);
  console.log('---------------------------------------------------------------\n');
}

module.exports = { sendEmail, outbox };
