import nodemailer, { type Transporter } from 'nodemailer';

import { env } from '../../shared/config/env.js';
import { logger } from '../../shared/utils/logger.js';

let transporter: Transporter | null = null;

/** A mail server on this computer (e.g. Mailpit for local testing): no login or TLS needed. */
function isLocalHost(host: string): boolean {
  return ['localhost', '127.0.0.1', '::1'].includes(host.trim().toLowerCase());
}

/**
 * True when email is set up in .env. "Forgot password?" is hidden on the sign-in page otherwise.
 * A real mail server needs SMTP_USER and SMTP_PASSWORD; a local one (localhost) doesn't.
 */
export function emailEnabled(): boolean {
  const e = env();
  if (!e.SMTP_HOST || !e.EMAIL_FROM) return false;
  return isLocalHost(e.SMTP_HOST) || Boolean(e.SMTP_USER && e.SMTP_PASSWORD);
}

function transport(): Transporter {
  if (transporter) return transporter;
  const e = env();
  const local = isLocalHost(e.SMTP_HOST);
  const login = Boolean(e.SMTP_USER && e.SMTP_PASSWORD);
  transporter = nodemailer.createTransport({
    host: e.SMTP_HOST,
    port: e.SMTP_PORT,
    secure: e.SMTP_SECURE,
    // Remote servers must use STARTTLS when not on implicit TLS; a local test server may not.
    requireTLS: !e.SMTP_SECURE && !local,
    ignoreTLS: local && !e.SMTP_SECURE,
    auth: login ? { user: e.SMTP_USER, pass: e.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transporter;
}

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/**
 * Sends the reset link. Never throws: a mail failure is logged (without the link) and the caller
 * answers the same way, so the page can't be used to learn anything.
 */
export async function sendPasswordReset(
  to: string,
  name: string,
  link: string,
  minutes: number,
): Promise<void> {
  const e = env();
  const subject = 'Reset your Adverix password';
  const text = [
    `Hi ${name},`,
    '',
    'Someone asked to reset the password for your Adverix account. If it was you, open this link to pick a new one:',
    '',
    link,
    '',
    `The link works once and stops working after ${minutes} minutes. Using it signs you out on every device.`,
    '',
    "If you didn't ask for this, ignore this email. Your password stays the same.",
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#141a26">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #dde2ec;border-radius:10px">
<tr><td style="padding:28px 28px 8px;font-size:18px;font-weight:bold">Reset your Adverix password</td></tr>
<tr><td style="padding:8px 28px;font-size:14px;line-height:1.6">Hi ${escape(name)},<br>Someone asked to reset the password for your Adverix account. If it was you, pick a new one here:</td></tr>
<tr><td style="padding:16px 28px"><a href="${escape(link)}" style="display:inline-block;background:#2f5bea;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:6px">Choose a new password</a></td></tr>
<tr><td style="padding:0 28px 8px;font-size:13px;line-height:1.6;color:#556275">The link works once and stops working after ${minutes} minutes. Using it signs you out on every device.</td></tr>
<tr><td style="padding:8px 28px 28px;font-size:13px;line-height:1.6;color:#556275">If you didn't ask for this, ignore this email. Your password stays the same.</td></tr>
</table></td></tr></table></body></html>`;
  try {
    const info = await transport().sendMail({
      from: `"${e.EMAIL_FROM_NAME}" <${e.EMAIL_FROM}>`,
      to,
      subject,
      text,
      html,
    });
    logger.info({ messageId: info.messageId }, 'password reset email sent');
  } catch (err) {
    logger.error({ err: (err as Error).message }, 'password reset email failed');
  }
}
