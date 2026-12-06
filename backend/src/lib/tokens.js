// Random tokens for sessions and confirm-email links.
// We give the token to the user (cookie or email link) and keep only its
// SHA-256 hash in the database. If the database leaks, the hashes are useless.
const crypto = require('crypto');

// 32 random bytes = 64 hex characters. Impossible to guess.
function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = { newToken, hashToken };
