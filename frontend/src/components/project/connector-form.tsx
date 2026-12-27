'use client';

import { ChevronRight, KeyRound, Radio, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { FormSection } from '@/components/ui/form-section';
import type { Connector } from '@/lib/types';
import { cn } from '@/lib/utils';

import {
  BEFORE_CHAT_TEMPLATES,
  BODY_PRESETS,
  CONNECTOR_PRESETS,
  SIGN_IN_TEMPLATES,
  baseOf,
  savedNames,
  usesLogin,
  type ConnectorDraft,
  type KV,
} from './connector-draft';
import { KvEditor } from './kv-editor';
import { ExtractEditor, StepList } from './step-editor';

// The pages import the form's data helpers from here too.
export {
  BODY_PRESETS,
  CONNECTOR_PRESETS,
  draftFrom,
  draftReady,
  emptyDraft,
  flowSummary,
  toConnector,
  toLoginCredentials,
  toSecrets,
  toSecretValues,
  type ConnectorDraft,
  type ConnectorPreset,
  type KV,
} from './connector-draft';

const CONVERSATION_HELP: Record<Connector['conversation'], string> = {
  history:
    'Provvex sends the whole conversation each turn as {{messages}}: a JSON array of {role, content}.',
  session:
    'The bot keeps the conversation itself. Provvex sends one message per turn, plus a chat id ({{session_id}}, a saved value, or a cookie).',
  single: 'Each message is sent on its own; the bot remembers nothing between turns.',
};

const PATH_HINT =
  'Where the reply text is, e.g. "reply" or "choices[0].message.content". Also: [-1] last item, [*] every item, ..text any depth. Empty = whole body.';

/** Wizard only: pick a preset to pre-fill the form. Keeps the sign-in username and password if already typed. */
export function PresetPicker({
  value,
  onChange,
  bare,
}: {
  value: ConnectorDraft;
  onChange: (d: ConnectorDraft) => void;
  bare?: boolean;
}) {
  const [base, setBase] = useState('http://localhost:8080');
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className={bare ? '' : 'rounded-lg border border-line bg-raised/40 p-4'}>
      {!bare && (
        <>
          <div className="mb-1 flex items-center gap-2 text-sm font-medium">
            <Sparkles className="h-4 w-4 text-accent" /> Start from a preset
          </div>
          <p className="mb-3 text-xs text-muted">
            Fills in the fields below for a common API shape. Check them against your chatbot&apos;s
            API, then test.
          </p>
        </>
      )}
      <Field label="Your app's base URL" className="mb-3">
        <Input
          className="font-mono text-xs"
          value={base}
          onChange={(e) => setBase(e.target.value)}
          placeholder="http://localhost:8080"
        />
      </Field>
      <div className="grid gap-2 sm:grid-cols-2">
        {CONNECTOR_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            disabled={!/^https?:\/\/.+/.test(base.trim())}
            onClick={() => {
              setPicked(p.key);
              onChange({
                ...p.build(base.trim().replace(/\/+$/, '')),
                username: value.username,
                password: value.password,
              });
            }}
            className={cn(
              'rounded-md border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              picked === p.key ? 'border-accent bg-accent/10' : 'border-line hover:border-faint',
            )}
          >
            <div className="text-sm font-medium">{p.label}</div>
            <div className="mt-0.5 text-xs text-muted">{p.description}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Reply format, where the answer is, an optional pattern and the timeout. Used by the form and the wizard. */
export function ReplyFields({
  value,
  onChange,
  errors = {},
}: {
  value: ConnectorDraft;
  onChange: (d: ConnectorDraft) => void;
  errors?: Record<string, string>;
}) {
  const set = (patch: Partial<ConnectorDraft>) => onChange({ ...value, ...patch });
  return (
    <div className="space-y-4">
      <Field label="Reply format">
        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              ['json', 'One response', 'The reply is read at a path (JSON) or is the whole body.'],
              ['sse', 'Event stream (SSE)', 'Streamed events are joined into one reply.'],
              ['jsonl', 'JSON lines', 'One JSON object per line (Ollama, NDJSON).'],
            ] as const
          ).map(([mode, label, help]) => (
            <button
              key={mode}
              type="button"
              onClick={() =>
                set({
                  responseMode: mode,
                  // JSON lines usually carry text at message.content and errors at "error".
                  ...(mode === 'jsonl' && value.stream.textPath === 'content'
                    ? {
                        stream: {
                          ...value.stream,
                          textPath: 'message.content',
                          errorPath: 'error',
                        },
                      }
                    : {}),
                })
              }
              className={cn(
                'flex items-start gap-2 rounded-md border px-3 py-2 text-left transition-colors',
                value.responseMode === mode
                  ? 'border-accent bg-accent/10'
                  : 'border-line hover:border-faint',
              )}
            >
              {mode !== 'json' && <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />}
              <span>
                <span className="block text-sm">{label}</span>
                <span className="block text-xs text-muted">{help}</span>
              </span>
            </button>
          ))}
        </div>
      </Field>

      {value.responseMode === 'json' ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Reply path" error={errors['connector.responsePath']} hint={PATH_HINT}>
            <Input
              className="font-mono text-xs"
              value={value.responsePath}
              onChange={(e) => set({ responsePath: e.target.value })}
            />
          </Field>
          <Field label="Timeout (ms)" optional hint="Default from the server, usually 30000.">
            <Input
              type="number"
              min={1000}
              max={120000}
              value={value.timeoutMs}
              onChange={(e) => set({ timeoutMs: e.target.value })}
            />
          </Field>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={
              value.responseMode === 'sse' ? 'Text path in each event' : 'Text path in each line'
            }
            hint={
              value.responseMode === 'sse'
                ? 'Where the text is in each event\'s JSON data, e.g. "content" or "choices[0].delta.content". Empty = raw data.'
                : 'Where the text is in each line, e.g. "message.content" (Ollama chat) or "response". Empty = the raw line.'
            }
          >
            <Input
              className="font-mono text-xs"
              value={value.stream.textPath}
              onChange={(e) => set({ stream: { ...value.stream, textPath: e.target.value } })}
            />
          </Field>
          {value.responseMode === 'sse' ? (
            <>
              <Field
                label="Token event name"
                optional
                hint='Only events with this name carry text, e.g. "token". Empty = all events.'
              >
                <Input
                  className="font-mono text-xs"
                  value={value.stream.tokenEvent}
                  onChange={(e) => set({ stream: { ...value.stream, tokenEvent: e.target.value } })}
                />
              </Field>
              <Field label="Error event name" hint="An event with this name fails the turn.">
                <Input
                  className="font-mono text-xs"
                  value={value.stream.errorEvent}
                  onChange={(e) => set({ stream: { ...value.stream, errorEvent: e.target.value } })}
                />
              </Field>
            </>
          ) : (
            <Field
              label="Error path"
              optional
              hint='A line that has this field fails the turn, e.g. "error".'
            >
              <Input
                className="font-mono text-xs"
                value={value.stream.errorPath}
                onChange={(e) => set({ stream: { ...value.stream, errorPath: e.target.value } })}
              />
            </Field>
          )}
          <Field
            label="Timeout (ms)"
            optional
            hint="The whole stream must finish within this. Default 30000."
          >
            <Input
              type="number"
              min={1000}
              max={120000}
              value={value.timeoutMs}
              onChange={(e) => set({ timeoutMs: e.target.value })}
            />
          </Field>
        </div>
      )}
      <Field
        label="Reply pattern"
        optional
        error={errors['connector.responseRegex']}
        hint='A regular expression that picks the text out of the reply; the first group (…) is kept. E.g. "Answer: (.*)". Empty = keep it all.'
      >
        <Input
          className="font-mono text-xs"
          value={value.responseRegex}
          onChange={(e) => set({ responseRegex: e.target.value })}
        />
      </Field>
    </div>
  );
}

/** A group inside Advanced, with a title and a short explanation. */
function Group({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <FormSection title={title} description={description}>
      {children}
    </FormSection>
  );
}

/** Stored (encrypted) secrets: names only, with Replace. */
function StoredSecrets({ names, onReplace }: { names: string[]; onReplace: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {names.length ? (
        names.map((n) => (
          <span
            key={n}
            className="rounded border border-line bg-surface px-2 py-1 font-mono text-xs"
          >
            {n}: ••••••••
          </span>
        ))
      ) : (
        <span className="text-sm text-faint">None stored.</span>
      )}
      <Button type="button" variant="secondary" size="sm" onClick={onReplace}>
        {names.length ? 'Replace' : 'Add'}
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
  storedSecretValueNames,
  replaceSecretValues,
  onReplaceSecretValues,
  storedLoginUsername,
  replaceLogin,
  onReplaceLogin,
}: {
  value: ConnectorDraft;
  onChange: (d: ConnectorDraft) => void;
  errors?: Record<string, string>;
  /** Setup page: names of the stored (encrypted) secret headers. */
  storedSecretNames?: string[];
  replaceSecrets?: boolean;
  onReplaceSecrets?: (v: boolean) => void;
  /** Setup page: names of the stored (encrypted) secret values. */
  storedSecretValueNames?: string[];
  replaceSecretValues?: boolean;
  onReplaceSecretValues?: (v: boolean) => void;
  /** Setup page: the stored sign-in username (the password never comes back). */
  storedLoginUsername?: string | null;
  replaceLogin?: boolean;
  onReplaceLogin?: (v: boolean) => void;
}) {
  const set = (patch: Partial<ConnectorDraft>) => onChange({ ...value, ...patch });
  const editingStored = storedSecretNames !== undefined;
  const saved = savedNames(value);
  const base = baseOf(value.url);
  const needsLogin = usesLogin(value);

  // Sign-in, before-chat steps, saved reply values and headers fold away: most chatbots need
  // none of them. They open when one has an error. Content-Type is set for everyone.
  const extraHeaders = value.headers.filter(
    (h) => h.key.trim() && h.key.trim().toLowerCase() !== 'content-type',
  ).length;
  const advancedSummary = [
    value.signIn.length &&
      `${value.signIn.length} sign-in ${value.signIn.length === 1 ? 'step' : 'steps'}`,
    value.beforeChat.length &&
      `${value.beforeChat.length} before-chat ${value.beforeChat.length === 1 ? 'step' : 'steps'}`,
    value.replyExtract.length && `${value.replyExtract.length} saved from replies`,
    extraHeaders > 0 && `${extraHeaders} extra ${extraHeaders === 1 ? 'header' : 'headers'}`,
    value.secretValues.some((s) => s.key.trim()) && 'secret values',
  ]
    .filter(Boolean)
    .join(', ');
  const advancedErrors = Object.entries(errors).filter(([k]) =>
    /^(connector\.(signIn|beforeChat|authHeaders|replyExtract|headers)|secretHeaders|secretValues|loginCredentials)/.test(
      k,
    ),
  );

  const placeholderList = (
    <>
      <code className="text-fg">{'{{prompt}}'}</code> (inside quotes in JSON),{' '}
      <code className="text-fg">{'{{messages}}'}</code> (no quotes, becomes a JSON array),{' '}
      <code className="text-fg">{'{{session_id}}'}</code>,{' '}
      <code className="text-fg">{'{{secret.NAME}}'}</code>
      {saved.map((x) => (
        <span key={x}>
          , <code className="text-fg">{`{{${x}}}`}</code>
        </span>
      ))}
    </>
  );

  return (
    <div>
      <FormSection
        title="Message request"
        description="The request that carries each attack message to the chatbot."
      >
        <div className="grid gap-4 sm:grid-cols-[110px_1fr]">
          <Field label="Method">
            <Select
              value={value.method}
              onChange={(e) => set({ method: e.target.value as ConnectorDraft['method'] })}
            >
              {(['POST', 'PUT', 'PATCH', 'GET'] as const).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          </Field>
          <Field
            label="Chat endpoint URL"
            error={errors['connector.url']}
            hint={
              value.method === 'GET' ? (
                <>
                  A GET request has no body: put the message in the URL, e.g. ?q=
                  {'{{prompt}}'}.
                </>
              ) : saved.length ? (
                <>
                  Can use {saved.map((x) => `{{${x}}}`).join(', ')}, e.g. /chats/{'{{'}
                  {saved[0]}
                  {'}}'}/messages
                </>
              ) : (
                'The endpoint your chatbot answers chat messages on (not a health check).'
              )
            }
          >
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
                  'rounded-md border px-3 py-2 text-left text-sm transition-colors',
                  value.conversation === m
                    ? 'border-accent bg-accent/10 text-fg'
                    : 'border-line text-muted hover:border-faint',
                )}
              >
                {m === 'history'
                  ? 'Full history'
                  : m === 'session'
                    ? 'Server session'
                    : 'Single message'}
              </button>
            ))}
          </div>
        </Field>

        {value.method !== 'GET' && (
          <Field
            label="Request body template"
            error={errors['connector.bodyTemplate']}
            hint={
              <>
                Placeholders: {placeholderList}. Filled in to match the Content-Type header: JSON,
                form (a=1&amp;b=2) or plain text.
              </>
            }
          >
            <Textarea
              className="min-h-[120px] font-mono text-xs"
              value={value.bodyTemplate}
              onChange={(e) => set({ bodyTemplate: e.target.value })}
              spellCheck={false}
            />
          </Field>
        )}
      </FormSection>

      <FormSection title="Reply" description="How Provvex reads the chatbot's answer.">
        <ReplyFields value={value} onChange={onChange} errors={errors} />
      </FormSection>

      <details open={advancedErrors.length > 0} className="group/adv border-t border-line">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-5 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-4 w-4 text-muted transition-transform group-open/adv:rotate-90" />
          <span className="text-lg font-semibold tracking-tight">Advanced</span>
          <span className="text-sm text-muted">
            Sign-in, steps before each chat, saved values, headers and secrets
            {advancedSummary ? `: ${advancedSummary}` : '. Only some chatbots need these.'}
          </span>
        </summary>

        {advancedErrors.length > 0 && (
          <ul className="mb-2 list-disc space-y-1 rounded-md border border-crit/40 bg-crit/5 py-2 pl-8 pr-3 text-sm text-crit">
            {advancedErrors.map(([k, v]) => (
              <li key={k}>
                <span className="font-mono text-xs">{k.replace(/^connector\./, '')}</span>: {v}
              </li>
            ))}
          </ul>
        )}

        <Group
          title="Sign-in"
          description="Requests run once per test and shared by every chat: log in, get a CSRF token, get an OAuth token. Values and cookies they get are hidden in every log. On a 401, Provvex signs in again once."
        >
          <StepList
            kind="signIn"
            value={value}
            onChange={onChange}
            templates={SIGN_IN_TEMPLATES}
            base={base}
          />
          {needsLogin &&
            (storedLoginUsername !== undefined && !replaceLogin ? (
              <div className="flex items-center gap-3 rounded-md border border-line px-3 py-2 text-sm">
                <KeyRound className="h-4 w-4 shrink-0 text-accent" />
                {storedLoginUsername ? (
                  <span className="min-w-0">
                    Signs in as{' '}
                    <span className="break-all font-mono text-xs">{storedLoginUsername}</span> ·
                    password stored encrypted
                  </span>
                ) : (
                  <span className="text-crit">No username and password stored yet.</span>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="ml-auto"
                  onClick={() => onReplaceLogin?.(true)}
                >
                  {storedLoginUsername ? 'Replace' : 'Add'}
                </Button>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Username / email"
                  hint="Fills {{username}}. Use a dedicated test account."
                  error={errors['loginCredentials.username']}
                >
                  <Input
                    autoComplete="off"
                    value={value.username}
                    onChange={(e) => set({ username: e.target.value })}
                  />
                </Field>
                <Field
                  label="Password"
                  hint="Fills {{password}}. Encrypted at rest, never shown again."
                  error={errors['loginCredentials.password']}
                >
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={value.password}
                    onChange={(e) => set({ password: e.target.value })}
                  />
                </Field>
              </div>
            ))}
          {value.signIn.length > 0 && (
            <Field
              label="Send after sign-in"
              optional
              hint="Headers added to every request after sign-in, e.g. Authorization: Bearer {{access_token}}."
            >
              <KvEditor
                rows={value.authHeaders}
                onChange={(authHeaders: KV[]) => set({ authHeaders })}
                addLabel="Add header"
              />
            </Field>
          )}
        </Group>

        <Group
          title="Before each chat"
          description="Requests run once for every new chat, before its first message, e.g. to create a conversation. Each attack gets its own chat."
        >
          <StepList
            kind="beforeChat"
            value={value}
            onChange={onChange}
            templates={BEFORE_CHAT_TEMPLATES}
            base={base}
          />
        </Group>

        <Group
          title="Values from the reply"
          description="For apps that hand out a chat id in their first reply. Saved after each reply and sent with the next message; empty until the first reply."
        >
          <ExtractEditor
            rows={value.replyExtract}
            onChange={(replyExtract) => set({ replyExtract })}
            max={5}
          />
        </Group>

        <Group
          title="Headers and secrets"
          description="Headers go with the message and before-chat requests. Sign-in steps send only their own headers."
        >
          <Field
            label="Headers"
            hint="Sent as written and stored in plain text. Put credentials under secret headers."
          >
            <KvEditor
              rows={value.headers}
              onChange={(headers) => set({ headers })}
              addLabel="Add header"
            />
          </Field>

          <div className="rounded-lg border border-line bg-raised/40 p-4">
            <div className="mb-1 flex items-center gap-2 text-sm font-medium">
              <KeyRound className="h-4 w-4 text-accent" /> Secret headers
            </div>
            <p className="mb-3 text-xs text-muted">
              Sent like headers, but encrypted at rest (AES-256-GCM) and never shown again. Only the
              names are visible after saving.
            </p>
            {editingStored && !replaceSecrets ? (
              <StoredSecrets
                names={storedSecretNames!}
                onReplace={() => onReplaceSecrets?.(true)}
              />
            ) : (
              <>
                <KvEditor
                  rows={value.secrets}
                  onChange={(secrets) => set({ secrets })}
                  secret
                  addLabel="Add secret header"
                />
                {editingStored && (
                  <p className="mt-2 text-xs text-med">
                    Saving replaces all stored secret headers with these. Leave every value empty to
                    remove them.{' '}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => onReplaceSecrets?.(false)}
                    >
                      Keep the stored ones
                    </button>
                  </p>
                )}
              </>
            )}
          </div>

          <div className="rounded-lg border border-line bg-raised/40 p-4">
            <div className="mb-1 flex items-center gap-2 text-sm font-medium">
              <KeyRound className="h-4 w-4 text-accent" /> Secret values
            </div>
            <p className="mb-3 text-xs text-muted">
              Named secrets you can use anywhere as{' '}
              <code className="text-fg">{'{{secret.NAME}}'}</code>: in a URL, header, body or
              sign-in step (API keys, client secrets). Encrypted, never shown again, hidden in every
              log.
            </p>
            {storedSecretValueNames !== undefined && !replaceSecretValues ? (
              <StoredSecrets
                names={storedSecretValueNames}
                onReplace={() => onReplaceSecretValues?.(true)}
              />
            ) : (
              <>
                <KvEditor
                  rows={value.secretValues}
                  onChange={(secretValues) => set({ secretValues })}
                  secret
                  addLabel="Add secret value"
                  keyPlaceholder="Name, e.g. api_key"
                  valuePlaceholder="Value"
                />
                {storedSecretValueNames !== undefined && (
                  <p className="mt-2 text-xs text-med">
                    Saving replaces all stored secret values with these.{' '}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => onReplaceSecretValues?.(false)}
                    >
                      Keep the stored ones
                    </button>
                  </p>
                )}
              </>
            )}
          </div>
        </Group>
      </details>
    </div>
  );
}
