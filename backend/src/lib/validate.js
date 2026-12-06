// Checks for what users send us. The server never trusts the front end:
// every value is checked here before it is used.
const { HttpError } = require('./errors');

// Throws 400 with a clear message if the value is not a non-empty text.
function requireText(value, field, { min = 1, max = 200 } = {}) {
  if (typeof value !== 'string') throw new HttpError(400, `${field} is required.`);
  const text = value.trim();
  if (text.length < min) throw new HttpError(400, `${field} must be at least ${min} characters.`);
  if (text.length > max) throw new HttpError(400, `${field} must be at most ${max} characters.`);
  return text;
}

// Emails are saved in lower case, so "Ana@Mail.com" and "ana@mail.com" are the same account.
function requireEmail(value) {
  const email = requireText(value, 'Email', { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Email is not valid.');
  }
  return email;
}

// Phone: digits, spaces, dashes and an optional + at the start. 8 to 15 digits.
function requirePhone(value) {
  const phone = requireText(value, 'Phone number', { max: 30 });
  const digits = phone.replace(/\D/g, '');
  if (!/^\+?[\d\s-]+$/.test(phone) || digits.length < 8 || digits.length > 15) {
    throw new HttpError(400, 'Phone number is not valid.');
  }
  return phone;
}

// bcrypt only looks at the first 72 bytes of a password, so longer ones are refused.
function requirePassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters.');
  }
  if (Buffer.byteLength(value, 'utf8') > 72) {
    throw new HttpError(400, 'Password must be at most 72 characters.');
  }
  return value;
}

// A whole number greater than 0 (ids). Accepts 5 or "5".
function requireId(value, field) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new HttpError(400, `${field} is not valid.`);
  }
  return number;
}

// A moment in time sent as text, e.g. "2026-12-10T19:00:00.000Z".
function requireDateTime(value, field) {
  if (typeof value !== 'string' || value.length > 40) throw new HttpError(400, `${field} is required.`);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${field} is not a valid date and time.`);
  return date;
}

module.exports = {
  requireText,
  requireEmail,
  requirePhone,
  requirePassword,
  requireId,
  requireDateTime,
};
