// Sends verification / MFA codes.
// MAIL_MODE=log    prints the code to the service log (testing only: codes end up in the journal)
// MAIL_MODE=resend sends through the Resend API (needs RESEND_API_KEY and MAIL_FROM)
// MAIL_MODE=smtp   sends through an SMTP server such as Gmail (needs SMTP_* and MAIL_FROM)
function createMailer({ mode, from, resendKey, smtp }) {
  const subjects = { verify_email: 'Verify your SysAdmin Notes email', login_mfa: 'Your SysAdmin Notes login code' };
  const body = (code) => `Your code is ${code}. It expires in 5 minutes. If you did not request it, ignore this email.`;

  if (mode === 'smtp') {
    const nodemailer = require('nodemailer'); // only needed in this mode
    const transport = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.port === 465, // 465 = SSL from the start, 587 = STARTTLS
      requireTLS: smtp.port !== 465,
      auth: { user: smtp.user, pass: smtp.pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    return async (to, purpose, code) => {
      await transport.sendMail({ from, to, subject: subjects[purpose], text: body(code) });
    };
  }

  if (mode === 'resend') {
    return async (to, purpose, code) => {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from, to, subject: subjects[purpose],
          text: `Your code is ${code}. It expires in 5 minutes. If you did not request it, ignore this email.`,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`Resend responded ${res.status}`);
    };
  }
  return async (to, purpose, code) => console.log(`[MAIL_MODE=log] ${purpose} code for ${to}: ${code}`);
}

module.exports = { createMailer };
