import nodemailer, { type Transporter } from 'nodemailer';

import { env } from '../../shared/config/env.js';
import { logger } from '../../shared/utils/logger.js';

let transporter: Transporter | null = null;

/**
 * True when Gmail is set up in .env (EMAIL_USER and EMAIL_PASS).
 * "Forgot password?" is hidden on the sign-in page otherwise.
 */
export function emailEnabled(): boolean {
  const e = env();
  return Boolean(e.EMAIL_USER && e.EMAIL_PASS);
}

function transport(): Transporter {
  if (transporter) return transporter;
  const e = env();
  transporter = nodemailer.createTransport({
    // Gmail over TLS from the first byte, so the password never goes out in clear.
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: e.EMAIL_USER, pass: e.EMAIL_PASS },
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

/** One plain, email-client-safe layout for every Adverix email: a heading, text, one button. */
function layout(o: {
  heading: string;
  intro: string;
  button: string;
  link: string;
  notes: string[];
}) {
  return `<!doctype html><html><body style="margin:0;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#141a26">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #dde2ec;border-radius:10px">
<tr><td style="padding:28px 28px 8px;font-size:18px;font-weight:bold">${escape(o.heading)}</td></tr>
<tr><td style="padding:8px 28px;font-size:14px;line-height:1.6">${o.intro}</td></tr>
<tr><td style="padding:16px 28px"><a href="${escape(o.link)}" style="display:inline-block;background:#2f5bea;color:#ffffff;text-decoration:none;font-weight:bold;font-size:14px;padding:11px 20px;border-radius:6px">${escape(o.button)}</a></td></tr>
${o.notes
  .map(
    (n, i) =>
      `<tr><td style="padding:${i === o.notes.length - 1 ? '8px 28px 28px' : '0 28px 8px'};font-size:13px;line-height:1.6;color:#556275">${escape(n)}</td></tr>`,
  )
  .join('\n')}
</table></td></tr></table></body></html>`;
}

/** Sends one email. Never throws: a failure is logged (without the content, which holds a link). */
async function send(kind: string, to: string, subject: string, text: string, html: string) {
  const e = env();
  try {
    const info = await transport().sendMail({
      from: `"${e.EMAIL_FROM_NAME}" <${e.EMAIL_USER}>`, // Gmail only sends as the signed-in account
      to,
      subject,
      text,
      html,
    });
    logger.info({ messageId: info.messageId, kind }, 'email sent');
    return true;
  } catch (err) {
    logger.error({ err: (err as Error).message, kind }, 'email failed');
    return false;
  }
}

/**
 * Sends the reset link. Never throws: the caller answers the same way either way, so the page
 * can't be used to learn anything.
 */
export async function sendPasswordReset(
  to: string,
  name: string,
  link: string,
  minutes: number,
): Promise<void> {
  const notes = [
    `The link works once and stops working after ${minutes} minutes. Using it signs you out on every device.`,
    "If you didn't ask for this, ignore this email. Your password stays the same.",
  ];
  const text = [
    `Hi ${name},`,
    '',
    'Someone asked to reset the password for your Adverix account. If it was you, open this link to pick a new one:',
    '',
    link,
    '',
    ...notes.flatMap((n) => [n, '']),
  ].join('\n');
  const html = layout({
    heading: 'Reset your Adverix password',
    intro: `Hi ${escape(name)},<br>Someone asked to reset the password for your Adverix account. If it was you, pick a new one here:`,
    button: 'Choose a new password',
    link,
    notes,
  });
  await send('password_reset', to, 'Reset your Adverix password', text, html);
}

/** Plain words for a project role, as people read it in an email. */
export const PROJECT_ROLE_WORDS = {
  red_team_admin: 'a Red team admin',
  red_team_tester: 'a Red team tester',
  red_team_viewer: 'a Red team viewer',
} as const;

export interface ProjectMention {
  name: string;
  role: keyof typeof PROJECT_ROLE_WORDS;
}

function projectsSentence(projects: ProjectMention[]): string {
  if (!projects.length) return '';
  const parts = projects.map((p) => `${p.name} as ${PROJECT_ROLE_WORDS[p.role]}`);
  const list =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
  return ` You're on ${list}.`;
}

/** Sends an invite with a "set your password" link. Returns false when the email could not go out. */
export async function sendInvite(
  to: string,
  name: string,
  invitedBy: string,
  link: string,
  days: number,
  projects: ProjectMention[] = [],
): Promise<boolean> {
  const notes = [
    `The link works once and stops working after ${days} days. If it runs out, ask ${invitedBy} to send a new one.`,
    "If you weren't expecting this, you can ignore this email.",
  ];
  const about = `${invitedBy} added you to Adverix, where your team tests its AI chatbots for security problems.${projectsSentence(projects)}`;
  const text = [
    `Hi ${name},`,
    '',
    `${about} Open this link to choose your password and sign in:`,
    '',
    link,
    '',
    ...notes.flatMap((n) => [n, '']),
  ].join('\n');
  const html = layout({
    heading: "You're invited to Adverix",
    intro: `Hi ${escape(name)},<br>${escape(about)} Choose your password to get started:`,
    button: 'Set your password',
    link,
    notes,
  });
  return send('invite', to, `${invitedBy} invited you to Adverix`, text, html);
}

/** Tells someone who already uses Adverix that they were added to a project. Never throws. */
export async function sendAddedToProject(
  to: string,
  name: string,
  addedBy: string,
  project: ProjectMention,
  link: string,
): Promise<void> {
  const role = PROJECT_ROLE_WORDS[project.role];
  const notes = ['You can see your role on every page of the project, next to its name.'];
  const text = [
    `Hi ${name},`,
    '',
    `${addedBy} added you to the ${project.name} project on Adverix as ${role}.`,
    '',
    link,
    '',
    ...notes,
  ].join('\n');
  const html = layout({
    heading: `You're on ${project.name}`,
    intro: `Hi ${escape(name)},<br>${escape(addedBy)} added you to the <b>${escape(project.name)}</b> project on Adverix as ${role}.`,
    button: 'Open the project',
    link,
    notes,
  });
  await send('added_to_project', to, `${addedBy} added you to ${project.name}`, text, html);
}
