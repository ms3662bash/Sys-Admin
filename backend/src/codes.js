const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const CODE_TTL_MINUTES = 5;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
// Different issuer from login tokens, so requireAuth rejects a challenge token.
const CHALLENGE_ISSUER = 'sysadmin-notes-mfa';

const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

// Keyed hash: a leaked auth_codes table does not reveal codes, and the
// 1,000,000 possible codes cannot be brute-forced offline without the secret.
const hashCode = (secret, userId, purpose, code) =>
  crypto.createHmac('sha256', secret).update(`${userId}:${purpose}:${code}`).digest('hex');

function codeMatches(secret, row, code) {
  const a = Buffer.from(hashCode(secret, row.user_id, row.purpose, code), 'hex');
  const b = Buffer.from(row.code_hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Proof that the password step passed. Only /mfa/verify and /resend-code accept it.
const signChallenge = (userId, secret) =>
  jwt.sign({}, secret, { algorithm: 'HS256', issuer: CHALLENGE_ISSUER, subject: String(userId), expiresIn: `${CODE_TTL_MINUTES}m` });

function readChallenge(token, secret) {
  try {
    const { sub } = jwt.verify(String(token), secret, { algorithms: ['HS256'], issuer: CHALLENGE_ISSUER });
    return Number(sub);
  } catch {
    return null;
  }
}

module.exports = {
  CODE_TTL_MINUTES, MAX_ATTEMPTS, RESEND_COOLDOWN_SECONDS,
  newCode, hashCode, codeMatches, signChallenge, readChallenge,
};
