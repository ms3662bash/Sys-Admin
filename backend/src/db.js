const mysql = require('mysql2/promise');

const createPool = (db) => mysql.createPool({ ...db, connectionLimit: 10, connectTimeout: 5000 });

// The only SQL in the app. execute() sends prepared statements, so user input
// is always bound as data and never becomes part of the query text.
function createUserStore(pool) {
  return {
    async findByUsername(username) {
      const [rows] = await pool.execute(
        'SELECT id, username, email, password_hash, email_verified FROM users WHERE username = ?', [username]);
      return rows[0];
    },
    async findByEmail(email) {
      const [rows] = await pool.execute(
        'SELECT id, username, email, email_verified FROM users WHERE email = ?', [email]);
      return rows[0];
    },
    async setEmailVerified(id) {
      await pool.execute('UPDATE users SET email_verified = 1 WHERE id = ?', [id]);
    },
    async findById(id) {
      const [rows] = await pool.execute('SELECT id, username, email FROM users WHERE id = ?', [id]);
      return rows[0];
    },
    async create(username, email, passwordHash) {
      const [result] = await pool.execute(
        'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)',
        [username, email, passwordHash]);
      return result.insertId;
    },
    ping: () => pool.query('SELECT 1'),

    // One-time codes (auth_codes). A new code cancels the user's older unused ones.
    async createCode(userId, purpose, codeHash, ttlMinutes) {
      await pool.execute(
        'UPDATE auth_codes SET used_at = NOW() WHERE user_id = ? AND purpose = ? AND used_at IS NULL', [userId, purpose]);
      await pool.execute(
        'INSERT INTO auth_codes (user_id, purpose, code_hash, expires_at) VALUES (?, ?, ?, NOW() + INTERVAL ? MINUTE)',
        [userId, purpose, codeHash, ttlMinutes]);
    },
    async findActiveCode(userId, purpose) {
      const [rows] = await pool.execute(
        `SELECT id, user_id, purpose, code_hash, attempts FROM auth_codes
         WHERE user_id = ? AND purpose = ? AND used_at IS NULL AND expires_at > NOW()
         ORDER BY id DESC LIMIT 1`, [userId, purpose]);
      return rows[0];
    },
    async secondsSinceLastCode(userId, purpose) {
      const [rows] = await pool.execute(
        `SELECT TIMESTAMPDIFF(SECOND, MAX(created_at), NOW()) AS age FROM auth_codes
         WHERE user_id = ? AND purpose = ?`, [userId, purpose]);
      return rows[0].age;
    },
    async addAttempt(codeId) {
      await pool.execute('UPDATE auth_codes SET attempts = attempts + 1 WHERE id = ?', [codeId]);
    },
    // Returns false if another request already used the code.
    async markCodeUsed(codeId) {
      const [result] = await pool.execute(
        'UPDATE auth_codes SET used_at = NOW() WHERE id = ? AND used_at IS NULL', [codeId]);
      return result.affectedRows === 1;
    },
  };
}

module.exports = { createPool, createUserStore };
