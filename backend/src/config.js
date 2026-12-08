function loadConfig(env = process.env) {
  const missing = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'JWT_SECRET'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing in .env: ${missing.join(', ')}`);
  if (env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  const mailMode = env.MAIL_MODE || 'log';
  if (!['log', 'resend', 'smtp'].includes(mailMode)) throw new Error('MAIL_MODE must be log, resend or smtp');
  if (mailMode === 'resend' && !(env.RESEND_API_KEY && env.MAIL_FROM)) {
    throw new Error('MAIL_MODE=resend needs RESEND_API_KEY and MAIL_FROM');
  }
  const smtpMissing = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'MAIL_FROM'].filter((k) => !env[k]);
  if (mailMode === 'smtp' && smtpMissing.length) throw new Error(`MAIL_MODE=smtp needs ${smtpMissing.join(', ')}`);
  return {
    mail: {
      mode: mailMode,
      from: env.MAIL_FROM,
      resendKey: env.RESEND_API_KEY,
      smtp: {
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT || 465),
        user: env.SMTP_USER,
        pass: (env.SMTP_PASS || '').replace(/\s+/g, ''), // Google shows app passwords with spaces
      },
    },
    port: Number(env.PORT || 3000),
    corsOrigins: (env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    bcryptRounds: Number(env.BCRYPT_ROUNDS || 12),
    jwt: { secret: env.JWT_SECRET, expiresIn: env.JWT_EXPIRES_IN || '1h' },
    db: {
      host: env.DB_HOST,
      port: Number(env.DB_PORT || 3306),
      database: env.DB_NAME || 'sysadmin_db',
      user: env.DB_USER,
      password: env.DB_PASSWORD,
    },
  };
}

module.exports = { loadConfig };
