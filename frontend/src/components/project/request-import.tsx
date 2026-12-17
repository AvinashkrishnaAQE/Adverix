'use client';

import { CheckCircle2, Info, TerminalSquare } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Textarea } from '@/components/ui/form';
import { draftFromRequest, parseRequest } from '@/lib/request-import';

import type { ConnectorDraft } from './connector-draft';

const EXAMPLE = `curl 'https://bot.example.com/api/chat' \\
  -H 'Content-Type: application/json' \\
  -H 'Authorization: Bearer eyJ…' \\
  --data-raw '{"message":"hello","stream":false}'`;

/**
 * Paste a real request (cURL or raw HTTP) and the message request is filled from it. Credential
 * headers become secret headers; {{prompt}} goes where the message was. Nothing is sent or saved.
 */
export function RequestImport({
  value,
  onChange,
}: {
  value: ConnectorDraft;
  /** movedSecrets: header names that went to secret headers, so the page can open them. */
  onChange: (d: ConnectorDraft, movedSecrets: string[]) => void;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [notes, setNotes] = useState<string[] | null>(null);
  const [moved, setMoved] = useState<string[]>([]);

  function apply() {
    setError('');
    setNotes(null);
    try {
      const r = draftFromRequest(parseRequest(text), value);
      onChange(r.draft, r.movedSecrets);
      setNotes(r.notes);
      setMoved(r.movedSecrets);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Open your chatbot in the browser, send a message, then in DevTools → Network right-click the
        chat request and choose <span className="text-fg">Copy → Copy as cURL (bash)</span>. A raw
        request from Burp or Postman works too.
      </p>
      <Field label="cURL command or raw HTTP request" error={error || undefined}>
        <Textarea
          className="min-h-[140px] font-mono text-xs"
          spellCheck={false}
          placeholder={EXAMPLE}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" onClick={apply} disabled={!text.trim()}>
          <TerminalSquare className="h-4 w-4" /> Fill the form
        </Button>
        <span className="text-xs text-faint">Nothing is sent or saved until you test or save.</span>
      </div>
      {notes && (
        <div className="rounded-md border border-line bg-surface p-3 text-sm">
          <div className="mb-2 flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-4 w-4 text-ok" /> Filled in. Check these:
          </div>
          <ul className="space-y-1.5">
            {moved.length > 0 && (
              <li className="flex gap-2 text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                <span>Moved to encrypted secret headers (under Advanced): {moved.join(', ')}.</span>
              </li>
            )}
            {notes.map((n) => (
              <li key={n} className="flex gap-2 text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
                <span>{n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
