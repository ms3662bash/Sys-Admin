// Manual testing without the shared database: starts a throwaway local MySQL,
// creates the tables, and runs the API. Codes go out per MAIL_MODE in .env (log = printed here).
// Usage: node test/dev-server.js   (port from PORT, default 3000; data is lost on exit)
require('dotenv').config({ quiet: true });
const fs = require('node:fs');
const path = require('node:path');
const { createDB } = require('mysql-memory-server');
const { loadConfig } = require('../src/config');
const { createPool, createUserStore } = require('../src/db');
const { createApp } = require('../src/app');
const { createMailer } = require('../src/mailer');

(async () => {
  const db = await createDB({ version: '8.4.x', dbName: 'sysadmin_db' });
  const config = loadConfig({ ...process.env, DB_HOST: '127.0.0.1', DB_USER: db.username, DB_PASSWORD: 'unused' });
  const pool = createPool({ host: '127.0.0.1', port: db.port, user: db.username, password: '', database: db.dbName });
  const sql = (f) => fs.readFileSync(path.join(__dirname, '../sql', f), 'utf8').replace(/--.*$/gm, '');
  for (const stmt of [sql('users.sql'), ...sql('mfa.sql').split(';')].map((s) => s.trim()).filter(Boolean)) {
    await pool.query(stmt);
  }
  const server = createApp(createUserStore(pool), config, createMailer(config.mail)).listen(config.port, () =>
    console.log(`DEV API on port ${config.port} with a throwaway database, mail ${config.mail.mode}. Ctrl+C to stop.`));
  process.on('SIGINT', () => server.close(() => pool.end().finally(() => db.stop().finally(() => process.exit(0)))));
})().catch((err) => { console.error(err); process.exit(1); });
