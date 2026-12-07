# SysAdmin Notes backend

Express API with bcrypt and JWT auth, storing users in MySQL (`sysadmin_db`).

| Endpoint | Send | Success |
|---|---|---|
| `POST /api/auth/register` | `username, email, password` | 201 `{success, verificationRequired, email}`, emails a code |
| `POST /api/auth/verify` | `email, code` | 200, marks the email verified |
| `POST /api/auth/login` | `username, password` | 200 `{success, mfaRequired, challengeToken, email}`, emails a code; 403 `{needsVerification}` if unverified |
| `POST /api/auth/mfa/verify` | `challengeToken, code` | 200 `{success, token, user}` |
| `POST /api/auth/resend-code` | `challengeToken` (login) or `email` (verification) | 200; 429 within 60 s of the last code |
| `POST /api/auth/logout` | `Authorization: Bearer <token>` | 200 |
| `GET /api/auth/me` | `Authorization: Bearer <token>` | 200 `{success, user}` |
| `GET /api/health` | nothing | 200, or 503 if the database is unreachable |

Errors are `{success: false, error, message}`.

Codes are 6 digits, expire after 5 minutes, allow 5 wrong tries, and are stored only as HMAC-SHA256 hashes.
The challenge token is a 5-minute JWT with its own issuer: it proves the password step passed and is not accepted as a login token.
`MAIL_MODE=log` prints codes to the service log for testing; `MAIL_MODE=resend` emails them (see `.env.example`).

## Run
1. `npm install`
2. Copy `.env.example` to `.env` and fill in `DB_USER`, `DB_PASSWORD` and `JWT_SECRET`
3. If `sysadmin_db` has no `users` table, create it from `sql/users.sql`, then run `sql/mfa.sql` once (and the GRANTs in its header)
4. `npm start`

`npm test` uses a throwaway local MySQL (Ubuntu needs `libaio1t64`).
