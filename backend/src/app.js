const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const bcrypt = require('bcrypt');
const { rateLimit } = require('express-rate-limit');
const { parseRegister, parseLogin, parseEmailCode, parseChallengeCode } = require('./validate');
const { signToken, requireAuth } = require('./tokens');
const codes = require('./codes');

// sendMail(to, purpose, code) delivers a one-time code (see mailer.js).
function createApp(users, config, sendMail) {
  const app = express();
  // `message` duplicates `error` because the verify page reads data.message.
  const fail = (res, status, error, extra) => res.status(status).json({ success: false, error, message: error, ...extra });
  const secret = config.jwt.secret;
  const publicUser = (u) => ({ id: u.id, username: u.username, email: u.email });

  async function sendCode(user, purpose) {
    const code = codes.newCode();
    await users.createCode(user.id, purpose, codes.hashCode(secret, user.id, purpose, code), codes.CODE_TTL_MINUTES);
    await sendMail(user.email, purpose, code);
  }
  const coolingDown = async (userId, purpose) => {
    const age = await users.secondsSinceLastCode(userId, purpose);
    return age !== null && age < codes.RESEND_COOLDOWN_SECONDS;
  };

  // Checks a code and uses it up. Returns null on success, or an error message.
  async function useCode(userId, purpose, code) {
    const row = await users.findActiveCode(userId, purpose);
    if (!row) return 'Invalid or expired code. Request a new one.';
    if (row.attempts >= codes.MAX_ATTEMPTS) {
      await users.markCodeUsed(row.id);
      return 'Too many wrong attempts. Request a new code.';
    }
    if (!codes.codeMatches(secret, row, code)) {
      await users.addAttempt(row.id);
      return 'Invalid or expired code.';
    }
    return (await users.markCodeUsed(row.id)) ? null : 'Invalid or expired code.';
  }
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.authLimit || 50,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many attempts. Please try again later.' },
  });
  // Compared when the username is unknown, so response time does not reveal which names exist.
  const dummyHash = bcrypt.hashSync('unused', config.bcryptRounds);

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', async (req, res) => {
    try {
      await users.ping();
      res.json({ success: true, database: 'up' });
    } catch (err) {
      console.error('Database check failed:', err.code || err.message);
      res.status(503).json({ success: false, database: 'down' });
    }
  });

  app.post('/api/auth/register', limiter, async (req, res) => {
    const { error, value } = parseRegister(req.body);
    if (error) return fail(res, 400, error);
    const hash = await bcrypt.hash(value.password, config.bcryptRounds);
    let id;
    try {
      id = await users.create(value.username, value.email, hash);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') return fail(res, 409, 'Username or email is already registered.');
      throw err;
    }
    let message = 'Registration successful! Check your email for a verification code.';
    try {
      await sendCode({ id, email: value.email }, 'verify_email');
    } catch (err) {
      console.error('Verification email failed:', err.message);
      message = 'Account created, but the code could not be sent. Use "Resend code" on the next page.';
    }
    res.status(201).json({ success: true, verificationRequired: true, email: value.email, message });
  });

  // Password step. Returns a challenge token (not a login token) and emails a code.
  app.post('/api/auth/login', limiter, async (req, res) => {
    const { error, value } = parseLogin(req.body);
    if (error) return fail(res, 400, error);
    const user = await users.findByUsername(value.username);
    const matches = await bcrypt.compare(value.password, user ? user.password_hash : dummyHash);
    if (!user || !matches) return fail(res, 401, 'Invalid credentials.');

    if (!user.email_verified) {
      if (!(await coolingDown(user.id, 'verify_email'))) {
        await sendCode(user, 'verify_email').catch((err) => console.error('Verification email failed:', err.message));
      }
      return fail(res, 403, 'Please verify your email first. We sent you a code.', { needsVerification: true, email: user.email });
    }
    try {
      await sendCode(user, 'login_mfa');
    } catch (err) {
      console.error('MFA email failed:', err.message);
      return fail(res, 502, 'Could not send your login code. Please try again.');
    }
    res.json({
      success: true, mfaRequired: true, email: user.email,
      challengeToken: codes.signChallenge(user.id, secret),
      message: 'Password accepted. Enter the code we emailed you.',
    });
  });

  // MFA step: challenge token + emailed code -> real login token.
  app.post('/api/auth/mfa/verify', limiter, async (req, res) => {
    const { error, value } = parseChallengeCode(req.body);
    if (error) return fail(res, 400, error);
    const userId = codes.readChallenge(value.challengeToken, secret);
    if (!userId) return fail(res, 401, 'Your login session expired. Please log in again.');
    const problem = await useCode(userId, 'login_mfa', value.code);
    if (problem) return fail(res, 401, problem);
    const user = await users.findById(userId);
    if (!user) return fail(res, 401, 'Your login session expired. Please log in again.');
    res.json({ success: true, message: 'Login successful!', token: signToken(user, config.jwt), user: publicUser(user) });
  });

  // Email verification after registering (or when login says the email is unverified).
  app.post('/api/auth/verify', limiter, async (req, res) => {
    const { error, value } = parseEmailCode(req.body);
    if (error) return fail(res, 400, error);
    const user = await users.findByEmail(value.email);
    if (!user) return fail(res, 400, 'Invalid or expired code.');
    if (user.email_verified) return res.json({ success: true, message: 'Email already verified. You can log in.' });
    const problem = await useCode(user.id, 'verify_email', value.code);
    if (problem) return fail(res, 400, problem);
    await users.setEmailVerified(user.id);
    res.json({ success: true, message: 'Email verified! You can now log in.' });
  });

  // With a challenge token: new login code. Otherwise: new email-verification code.
  // The email path always gives the same answer, so it does not reveal which emails exist.
  app.post('/api/auth/resend-code', limiter, async (req, res) => {
    const { challengeToken, email } = req.body || {};
    if (challengeToken !== undefined) {
      const userId = typeof challengeToken === 'string' && codes.readChallenge(challengeToken, secret);
      const user = userId && (await users.findById(userId));
      if (!user) return fail(res, 401, 'Your login session expired. Please log in again.');
      if (await coolingDown(user.id, 'login_mfa')) return fail(res, 429, 'Please wait a minute before requesting another code.');
      await sendCode(user, 'login_mfa');
      return res.json({ success: true, message: 'A new code has been sent.' });
    }
    if (typeof email !== 'string' || email.length > 100) return fail(res, 400, 'Enter your email address.');
    const user = await users.findByEmail(email.trim().toLowerCase());
    if (user && !user.email_verified) {
      if (await coolingDown(user.id, 'verify_email')) return fail(res, 429, 'Please wait a minute before requesting another code.');
      await sendCode(user, 'verify_email');
    }
    res.json({ success: true, message: 'If that account needs verification, a new code has been sent.' });
  });

  app.post('/api/auth/logout', requireAuth(users, config.jwt), (req, res) => {
    if (config.cookieName) {
      res.clearCookie(config.cookieName, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
      });
    }
    res.json({ success: true, message: 'Logged out successfully.' });
  });

  app.get('/api/auth/me', requireAuth(users, config.jwt), (req, res) => {
    res.json({ success: true, user: req.user });
  });

  app.use((req, res) => fail(res, 404, 'Not found.'));
  app.use((err, req, res, next) => {
    if (err.status >= 400 && err.status < 500) return fail(res, err.status, 'Invalid request body.');
    console.error('Request failed:', err.code || err.message);
    fail(res, 500, 'Server error. Please try again later.');
  });
  return app;
}

module.exports = { createApp };
