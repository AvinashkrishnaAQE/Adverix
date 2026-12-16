'use client';

import { Check, Copy, MailCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import type { InviteResult } from '@/lib/types';

/** "Avii Peesapati" -> "AP", for the round avatar. */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** What happened to an invite: emailed, or a link for the admin to pass on themselves. */
export function InviteOutcome({ email, invite }: { email: string; invite: InviteResult }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(invite.link ?? '');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy. Select the link and copy it by hand.');
    }
  }
  if (invite.emailed)
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-ok/40 bg-ok/10 px-4 py-3">
          <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-ok" />
          <p className="text-sm leading-relaxed">
            We emailed an invite to <span className="font-medium">{email}</span>.
          </p>
        </div>
        <ul className="space-y-1.5 text-sm text-muted">
          <li>• The link lets them choose their own password, then sign in.</li>
          <li>• It works once, for {invite.expiresInDays} days.</li>
          <li>
            • Not arrived? Ask them to check spam. A workspace admin can send a new one from People.
          </li>
        </ul>
      </div>
    );
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-raised/60 p-4">
        <div className="label-caps text-muted">Invite link for {email}</div>
        <div className="mt-2 flex items-center gap-2">
          <code className="flex-1 select-all break-all font-mono text-xs">{invite.link}</code>
          <Button variant="secondary" size="sm" onClick={copy}>
            {copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      </div>
      <ul className="space-y-1.5 text-sm text-muted">
        <li>• The email couldn&apos;t be sent, so share this link with them yourself.</li>
        <li>• Send it in a private message, not a shared channel.</li>
        <li>
          • It works once, for {invite.expiresInDays} days. This is the only time it&apos;s shown.
        </li>
      </ul>
    </div>
  );
}
