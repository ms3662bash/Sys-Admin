// Uses a throwaway local MySQL, never the shared sysadmin_db.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { createDB } = require('mysql-memory-server');
const { createPool, createUserStore } = require('../src/db');
const { createApp } = require('../src/app');

const secret = 's'.repeat(48);
const config = { corsOrigins: ['http://fe.test'], bcryptRounds: 4, authLimit: 1000, jwt: { secret, expiresIn: '1h' } };
const alice = { username: 'alice', email: 'Alice@Example.com', password: 'Str0ng!Passw' };
let db, pool, app, token;
const sent = []; // codes the fake mailer "emailed"
const sendMail = async (to, purpose, code) => { sent.push({ to, purpose, code }); };
const lastCode = (purpose) => sent.filter((m) => m.purpose === purpose).at(-1).code;
const wrong = (code) => String((Number(code) + 1) % 1e6).padStart(6, '0');
const post = (route, body) => request(app).post(`/api/auth/${route}`).send(body);
const me = (t) => request(app).get('/api/auth/me').set('Authorization', `Bearer ${t}`);

before(async () => {
  db = await createDB({ version: '8.4.x', dbName: 'sysadmin_db' });
  pool = createPool({ host: '127.0.0.1', port: db.port, user: db.username, password: '', database: db.dbName });
  await pool.query(fs.readFileSync(path.join(__dirname, '../sql/users.sql'), 'utf8'));
  const mfaSql = fs.readFileSync(path.join(__dirname, '../sql/mfa.sql'), 'utf8').replace(/--.*$/gm, '');
  for (const stmt of mfaSql.split(';').map((x) => x.trim()).filter(Boolean)) await pool.query(stmt);
  app = createApp(createUserStore(pool), config, sendMail);
}, { timeout: 240000 });
after(async () => { await pool?.end(); await db?.stop(); });

test('register stores a bcrypt hash', async () => {
  assert.equal((await post('register', alice)).status, 201);
  const [[row]] = await pool.query('SELECT * FROM users');
  assert.match(row.password_hash, /^\$2b\$04\$.{53}$/);
  assert.equal(row.email, 'alice@example.com');
});
test('duplicates give 409', async () => {
  assert.equal((await post('register', { ...alice, email: 'x@example.com' })).status, 409);
  assert.equal((await post('register', { ...alice, username: 'bob' })).status, 409);
});
test('bad registration input gives 400', async () => {
  for (const change of [{ username: '' }, { username: { $ne: null } }, { username: "x' OR 1=1" }, { email: 'nope' }, { email: 'a'.repeat(95) + '@x.com' },
    { password: 'Sh0rt!' }, { password: 'nouppercase1!' }, { password: ['a'] }]) {
    assert.equal((await post('register', { ...alice, ...change })).status, 400, JSON.stringify(change));
  }
  assert.equal((await request(app).post('/api/auth/register')).status, 400);
});
test('register emails a verification code; login is refused until verified', async () => {
  const m = sent.find((x) => x.purpose === 'verify_email');
  assert.equal(m.to, 'alice@example.com');
  assert.match(m.code, /^\d{6}$/);
  const res = await post('login', { username: 'alice', password: alice.password });
  assert.equal(res.status, 403);
  assert.equal(res.body.needsVerification, true);
  assert.equal(res.body.token, undefined);
});
test('codes are stored hashed, never in plain text', async () => {
  const [rows] = await pool.query('SELECT code_hash FROM auth_codes');
  for (const r of rows) assert.ok(!sent.some((m) => r.code_hash.includes(m.code)) && /^[0-9a-f]{64}$/.test(r.code_hash));
});
test('email verification: wrong code fails, right code verifies once', async () => {
  const code = lastCode('verify_email');
  assert.equal((await post('verify', { email: 'alice@example.com', code: wrong(code) })).status, 400);
  assert.equal((await post('verify', { email: 'nobody@example.com', code })).status, 400);
  assert.equal((await post('verify', { email: 'ALICE@example.com', code })).status, 200);
  const [[row]] = await pool.query('SELECT email_verified FROM users');
  assert.equal(row.email_verified, 1);
});
test('login returns a challenge, not a token; the code turns it into a JWT that /me accepts', async () => {
  const res = await post('login', { username: 'alice', password: alice.password });
  assert.equal(res.status, 200);
  assert.equal(res.body.mfaRequired, true);
  assert.equal(res.body.token, undefined);
  const { challengeToken } = res.body;
  assert.equal((await me(challengeToken)).status, 401, 'challenge token must not work as a login token');
  const code = lastCode('login_mfa');
  assert.equal((await post('mfa/verify', { challengeToken, code: wrong(code) })).status, 401);
  const ok = await post('mfa/verify', { challengeToken, code });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.username, 'alice');
  token = ok.body.token;
  const { body } = await me(token);
  assert.deepEqual(Object.keys(body.user).sort(), ['email', 'id', 'username']);
  assert.equal((await post('mfa/verify', { challengeToken, code })).status, 401, 'code cannot be reused');
});
test('MFA locks after 5 wrong codes, and rejects forged or login tokens as challenges', async () => {
  await pool.query('UPDATE auth_codes SET created_at = NOW() - INTERVAL 2 MINUTE');
  const { challengeToken } = (await post('login', { username: 'alice', password: alice.password })).body;
  const code = lastCode('login_mfa');
  for (let i = 0; i < 5; i++) await post('mfa/verify', { challengeToken, code: wrong(code) });
  assert.equal((await post('mfa/verify', { challengeToken, code })).status, 401);
  const forged = jwt.sign({}, 'w'.repeat(48), { subject: '1', issuer: 'sysadmin-notes-mfa' });
  for (const t of [forged, token, 'junk']) assert.equal((await post('mfa/verify', { challengeToken: t, code })).status, 401);
  for (const c of ['12345', 'abcdef', { $ne: null }]) assert.equal((await post('mfa/verify', { challengeToken, code: c })).status, 400);
});
test('resend: new code replaces the old one, with a cooldown', async () => {
  await pool.query('UPDATE auth_codes SET created_at = NOW() - INTERVAL 2 MINUTE');
  const { challengeToken } = (await post('login', { username: 'alice', password: alice.password })).body;
  const first = lastCode('login_mfa');
  assert.equal((await post('resend-code', { challengeToken })).status, 429);
  await pool.query('UPDATE auth_codes SET created_at = NOW() - INTERVAL 2 MINUTE');
  assert.equal((await post('resend-code', { challengeToken })).status, 200);
  const second = lastCode('login_mfa');
  if (first !== second) assert.equal((await post('mfa/verify', { challengeToken, code: first })).status, 401);
  assert.equal((await post('mfa/verify', { challengeToken, code: second })).status, 200);
  const a = await post('resend-code', { email: 'alice@example.com' });
  const b = await post('resend-code', { email: 'nobody@example.com' });
  assert.deepEqual([a.status, a.body], [b.status, b.body], 'does not reveal which emails exist');
});
test('wrong password and unknown user get the same 401', async () => {
  const a = await post('login', { username: 'alice', password: 'Wr0ng!Passwd' });
  const b = await post('login', { username: 'nobody', password: 'Wr0ng!Passwd' });
  assert.equal(a.status, 401);
  assert.equal(b.status, 401);
  assert.deepEqual(a.body, b.body);
});
test('injection attempts fail', async () => {
  for (const u of ["alice' -- ", "' OR '1'='1", "a'; DROP TABLE users; --"]) {
    assert.equal((await post('login', { username: u, password: 'x' })).status, 401);
  }
  for (const v of [{ $ne: null }, ['alice'], 1, true, null]) {
    assert.equal((await post('login', { username: v, password: alice.password })).status, 400);
    assert.equal((await post('login', { username: 'alice', password: v })).status, 400);
  }
});
test('missing, forged, expired, unsigned and foreign tokens are rejected', async () => {
  const opts = { subject: '1', issuer: 'sysadmin-notes' };
  const bad = ['junk', jwt.sign({}, 'w'.repeat(48), opts), jwt.sign({}, secret, { ...opts, expiresIn: -10 }),
    jwt.sign({}, '', { ...opts, algorithm: 'none' }), jwt.sign({}, secret, { ...opts, issuer: 'other' }),
    jwt.sign({}, secret, { ...opts, subject: '9999' })];
  for (const t of bad) assert.equal((await me(t)).status, 401);
  assert.equal((await request(app).get('/api/auth/me')).status, 401);
});
test('malformed JSON gives 400, unknown route 404', async () => {
  assert.equal((await request(app).post('/api/auth/login').type('json').send('{')).status, 400);
  assert.equal((await request(app).get('/nope')).status, 404);
});
test('CORS allows only configured origins', async () => {
  const origin = async (o) => (await request(app).get('/api/health').set('Origin', o)).headers['access-control-allow-origin'];
  assert.equal(await origin('http://fe.test'), 'http://fe.test');
  assert.equal(await origin('http://evil.test'), undefined);
});
test('rate limit returns 429', async () => {
  const limited = createApp(createUserStore(pool), { ...config, authLimit: 2 });
  const hit = async () => (await request(limited).post('/api/auth/login').send({})).status;
  assert.deepEqual([await hit(), await hit(), await hit()], [400, 400, 429]);
});
test('token stops working once the user is deleted', async () => {
  await pool.query('DELETE FROM users');
  assert.equal((await me(token)).status, 401);
});
