'use client';

import { Eye, EyeOff, KeyRound, Plus, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import type { Connector } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface KV {
  key: string;
  value: string;
}

export interface ConnectorDraft {
  url: string;
  method: 'POST' | 'PUT';
  conversation: Connector['conversation'];
  bodyTemplate: string;
  responsePath: string;
  timeoutMs: string;
  headers: KV[];
  secrets: KV[];
}

export const BODY_PRESETS: Record<Connector['conversation'], string> = {
  history: '{\n  "messages": {{messages}}\n}',
  session: '{\n  "message": "{{prompt}}",\n  "session_id": "{{session_id}}"\n}',
  single: '{\n  "message": "{{prompt}}"\n}',
};

const CONVERSATION_HELP: Record<Connector['conversation'], string> = {
  history: 'Adverix sends the whole conversation each turn as {{messages}}: a JSON array of {role, content}.',
  session: 'The bot keeps the conversation server-side. Adverix sends one message per turn plus a {{session_id}}.',
  single: 'Each message is sent on its own; the bot remembers nothing between turns.',
};

export function emptyDraft(): ConnectorDraft {
  return {
    url: '',
    method: 'POST',
    conversation: 'history',
    bodyTemplate: BODY_PRESETS.history,
    responsePath: 'reply',
    timeoutMs: '',
    headers: [{ key: 'Content-Type', value: 'application/json' }],
    secrets: [{ key: 'Authorization', value: '' }],
  };
}

export function draftFrom(c: Connector): ConnectorDraft {
  return {
    url: c.url,
    method: c.method,
    conversation: c.conversation,
    bodyTemplate: c.bodyTemplate,
    responsePath: c.responsePath,
    timeoutMs: c.timeoutMs ? String(c.timeoutMs) : '',
    headers: Object.entries(c.headers ?? {}).map(([key, value]) => ({ key, value })),
    secrets: [{ key: 'Authorization', value: '' }],
  };
}

export function toConnector(d: ConnectorDraft): Connector {
  return {
    url: d.url.trim(),
    method: d.method,
    conversation: d.conversation,
    bodyTemplate: d.bodyTemplate,
    responsePath: d.responsePath.trim(),
    headers: Object.fromEntries(d.headers.filter((h) => h.key.trim()).map((h) => [h.key.trim(), h.value])),
    ...(d.timeoutMs.trim() ? { timeoutMs: Number(d.timeoutMs) } : {}),
  };
}

export function toSecrets(d: ConnectorDraft): Record<string, string> {
  return Object.fromEntries(d.secrets.filter((h) => h.key.trim() && h.value.trim()).map((h) => [h.key.trim(), h.value]));
}

function KvEditor({ rows, onChange, secret, addLabel }: { rows: KV[]; onChange: (r: KV[]) => void; secret?: boolean; addLabel: string }) {
  const [shown, setShown] = useState<Record<number, boolean>>({});
  const set = (i: number, patch: Partial<KV>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <Input className="w-2/5 font-mono text-xs" placeholder="Header name" value={r.key} onChange={(e) => set(i, { key: e.target.value })} />
          <div className="relative flex-1">
            <Input
              className={cn('font-mono text-xs', secret && 'pr-9')}
              type={secret && !shown[i] ? 'password' : 'text'}
              autoComplete="off"
              placeholder={secret ? 'Bearer …' : 'Value'}
              value={r.value}
              onChange={(e) => set(i, { value: e.target.value })}
            />
            {secret && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-fg"
                onClick={() => setShown((s) => ({ ...s, [i]: !s[i] }))}
                aria-label={shown[i] ? 'Hide value' : 'Show value'}
              >
                {shown[i] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove header">
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...rows, { key: '', value: '' }])}>
        <Plus className="h-3.5 w-3.5" /> {addLabel}
      </Button>
    </div>
  );
}

export function ConnectorForm({
  value,
  onChange,
  errors = {},
  storedSecretNames,
  replaceSecrets,
  onReplaceSecrets,
}: {
  value: ConnectorDraft;
  onChange: (d: ConnectorDraft) => void;
  errors?: Record<string, string>;
  /** Setup page: names of the stored (encrypted) secret headers. */
  storedSecretNames?: string[];
  replaceSecrets?: boolean;
  onReplaceSecrets?: (v: boolean) => void;
}) {
  const set = (patch: Partial<ConnectorDraft>) => onChange({ ...value, ...patch });
  const editingStored = storedSecretNames !== undefined;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-[110px_1fr]">
        <Field label="Method">
          <Select value={value.method} onChange={(e) => set({ method: e.target.value as 'POST' | 'PUT' })}>
            <option>POST</option>
            <option>PUT</option>
          </Select>
        </Field>
        <Field label="Chat endpoint URL" error={errors['connector.url']} hint="The REST endpoint your chatbot answers on.">
          <Input
            className="font-mono text-xs"
            placeholder="https://bot.staging.example.com/api/chat"
            value={value.url}
            onChange={(e) => set({ url: e.target.value })}
          />
        </Field>
      </div>

      <Field label="Conversation" hint={CONVERSATION_HELP[value.conversation]}>
        <div className="grid grid-cols-3 gap-2">
          {(['history', 'session', 'single'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                // Swap the body template only if it is still an untouched preset.
                const isPreset = Object.values(BODY_PRESETS).includes(value.bodyTemplate);
                set({ conversation: m, ...(isPreset ? { bodyTemplate: BODY_PRESETS[m] } : {}) });
              }}
              className={cn(
                'rounded-md border px-3 py-2 text-left text-sm capitalize transition-colors',
                value.conversation === m ? 'border-accent bg-accent/10 text-fg' : 'border-line text-muted hover:border-faint',
              )}
            >
              {m === 'history' ? 'Full history' : m === 'session' ? 'Server session' : 'Single message'}
            </button>
          ))}
        </div>
      </Field>

      <Field
        label="Request body template"
        error={errors['connector.bodyTemplate']}
        hint={
          <>
            Placeholders: <code className="text-fg">{'{{prompt}}'}</code> (inside quotes), <code className="text-fg">{'{{messages}}'}</code> (no
            quotes, becomes a JSON array), <code className="text-fg">{'{{session_id}}'}</code>.
          </>
        }
      >
        <Textarea className="min-h-[120px] font-mono text-xs" value={value.bodyTemplate} onChange={(e) => set({ bodyTemplate: e.target.value })} spellCheck={false} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Reply path" error={errors['connector.responsePath']} hint='Dot path to the reply text in the JSON response, e.g. "reply" or "choices.0.message.content". Empty = whole body.'>
          <Input className="font-mono text-xs" value={value.responsePath} onChange={(e) => set({ responsePath: e.target.value })} />
        </Field>
        <Field label="Timeout (ms)" optional hint="Default from the server, usually 30000.">
          <Input type="number" min={1000} max={120000} value={value.timeoutMs} onChange={(e) => set({ timeoutMs: e.target.value })} />
        </Field>
      </div>

      <Field label="Headers" hint="Sent as written and stored in plain text. Put credentials under secret headers.">
        <KvEditor rows={value.headers} onChange={(headers) => set({ headers })} addLabel="Add header" />
      </Field>

      <div className="rounded-lg border border-line bg-raised/40 p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-medium">
          <KeyRound className="h-4 w-4 text-accent" /> Secret headers
        </div>
        <p className="mb-3 text-xs text-muted">
          Encrypted at rest (AES-256-GCM) and never shown again or returned by the API. Only header names are visible after saving.
        </p>
        {editingStored && !replaceSecrets ? (
          <div className="flex flex-wrap items-center gap-2">
            {storedSecretNames!.length ? (
              storedSecretNames!.map((n) => (
                <span key={n} className="rounded border border-line bg-surface px-2 py-1 font-mono text-xs">
                  {n}: ••••••••
                </span>
              ))
            ) : (
              <span className="text-sm text-faint">None stored.</span>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={() => onReplaceSecrets?.(true)}>
              Replace
            </Button>
          </div>
        ) : (
          <>
            <KvEditor rows={value.secrets} onChange={(secrets) => set({ secrets })} secret addLabel="Add secret header" />
            {editingStored && (
              <p className="mt-2 text-xs text-med">
                Saving replaces all stored secret headers with these. Leave every value empty to remove them.{' '}
                <button type="button" className="underline" onClick={() => onReplaceSecrets?.(false)}>
                  Keep the stored ones
                </button>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
