-- MFA / email verification. Run once on sysadmin_db (Patrick's VM) after users.sql.
-- Afterwards grant the API user access, using the host shown by
-- SHOW GRANTS FOR 'sysadmin_api'@'<host>':
--   GRANT SELECT, INSERT, UPDATE ON sysadmin_db.auth_codes TO 'sysadmin_api'@'<host>';
--   GRANT SELECT (email_verified), UPDATE (email_verified) ON sysadmin_db.users TO 'sysadmin_api'@'<host>';

ALTER TABLE users ADD COLUMN email_verified TINYINT(1) NOT NULL DEFAULT 0;
-- Accounts created before this change count as verified, so nobody is locked out.
UPDATE users SET email_verified = 1;

CREATE TABLE auth_codes (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT NOT NULL,
  purpose    ENUM('verify_email', 'login_mfa') NOT NULL,
  code_hash  CHAR(64)  NOT NULL,             -- HMAC-SHA256 of the code, never the code itself
  expires_at DATETIME  NOT NULL,
  attempts   TINYINT   NOT NULL DEFAULT 0,
  used_at    DATETIME  NULL,
  created_at DATETIME  NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX (user_id, purpose)
);
