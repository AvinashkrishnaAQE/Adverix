'use client';

import { ChevronRight, Eye, EyeOff, KeyRound, Plus, Radio, Sparkles, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/form';
import { FormSection } from '@/components/ui/form-section';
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
  /** Reply format: one JSON body, or a server-sent event stream. */
  responseMode: 'json' | 'sse';
  stream: { textPath: string; tokenEvent: string; errorEvent: string; errorPath: string };
  loginOn: boolean;
  login: {
    url: string;
    bodyTemplate: string;
    tokenPath: string;
    headerName: string;
    headerPrefix: string;
  };
  username: string;
  password: string;
  setupOn: boolean;
  setup: { method: 'POST' | 'PUT' | 'GET'; url: string; bodyTemplate: string; extract: KV[] };
}

const DEFAULT_STREAM = {
  textPath: 'content',
  tokenEvent: '',
  errorEvent: 'error',
  errorPath: 'detail',
};
const DEFAULT_LOGIN = {
  url: '',
  bodyTemplate: '{\n  "email": "{{username}}",\n  "password": "{{password}}"\n}',
  tokenPath: 'access_token',
  headerName: 'Authorization',
  headerPrefix: 'Bearer ',
};
const DEFAULT_SETUP = {
  method: 'POST' as const,
  url: '',
  bodyTemplate: '{}',
  extract: [{ key: 'conversation_id', value: 'id' }],
};

export const BODY_PRESETS: Record<Connector['conversation'], string> = {
  history: '{\n  "messages": {{messages}}\n}',
  session: '{\n  "message": "{{prompt}}",\n  "session_id": "{{session_id}}"\n}',
  single: '{\n  "message": "{{prompt}}"\n}',
};

const CONVERSATION_HELP: Record<Connector['conversation'], string> = {
  history:
    'Adverix sends the whole conversation each turn as {{messages}}: a JSON array of {role, content}.',
  session:
    'The bot keeps the conversation server-side. Adverix sends one message per turn plus a {{session_id}}.',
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
    responseMode: 'json',
    stream: { ...DEFAULT_STREAM },
    loginOn: false,
    login: { ...DEFAULT_LOGIN },
    username: '',
    password: '',
    setupOn: false,
    setup: { ...DEFAULT_SETUP, extract: [...DEFAULT_SETUP.extract] },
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
    responseMode: c.stream ? 'sse' : 'json',
    stream: c.stream
      ? {
          textPath: c.stream.textPath,
          tokenEvent: c.stream.tokenEvent,
          errorEvent: c.stream.errorEvent,
          errorPath: c.stream.errorPath,
        }
      : { ...DEFAULT_STREAM },
    loginOn: Boolean(c.login),
    login: c.login
      ? {
          url: c.login.url,
          bodyTemplate: c.login.bodyTemplate,
          tokenPath: c.login.tokenPath,
          headerName: c.login.headerName,
          headerPrefix: c.login.headerPrefix,
        }
      : { ...DEFAULT_LOGIN },
    username: '',
    password: '',
    setupOn: Boolean(c.setup),
    setup: c.setup
      ? {
          method: c.setup.method,
          url: c.setup.url,
          bodyTemplate: c.setup.bodyTemplate,
          extract: Object.entries(c.setup.extract).map(([key, value]) => ({ key, value })),
        }
      : { ...DEFAULT_SETUP, extract: [...DEFAULT_SETUP.extract] },
  };
}

export interface ConnectorPreset {
  key: string;
  label: string;
  description: string;
  /** Builds a draft from the app's base URL, e.g. http://localhost:8080. */
  build: (base: string) => ConnectorDraft;
}

/** Starting points for common chat APIs. Every field stays editable afterwards. */
export const CONNECTOR_PRESETS: ConnectorPreset[] = [
  {
    key: 'json',
    label: 'Simple JSON chat API',
    description: 'One POST per message, JSON reply. Full history sent each turn.',
    build: (base) => ({ ...emptyDraft(), url: `${base}/chat` }),
  },
  {
    key: 'openai',
    label: 'OpenAI-compatible',
    description: 'POST /v1/chat/completions with an API key; reply at choices.0.message.content.',
    build: (base) => ({
      ...emptyDraft(),
      url: `${base}/v1/chat/completions`,
      bodyTemplate: '{\n  "model": "gpt-4o-mini",\n  "messages": {{messages}}\n}',
      responsePath: 'choices.0.message.content',
      secrets: [{ key: 'Authorization', value: 'Bearer ' }],
    }),
  },
  {
    key: 'login-stream',
    label: 'Login + new chat + streaming',
    description:
      'Signs in for a token, creates a conversation, streams the reply as SSE (FastAPI-style apps).',
    build: (base) => ({
      ...emptyDraft(),
      url: `${base}/api/v1/chats/{{conversation_id}}/messages`,
      conversation: 'session',
      bodyTemplate: '{\n  "content": "{{prompt}}"\n}',
      timeoutMs: '60000',
      secrets: [],
      responseMode: 'sse',
      stream: {
        textPath: 'content',
        tokenEvent: 'token',
        errorEvent: 'error',
        errorPath: 'detail',
      },
      loginOn: true,
      login: { ...DEFAULT_LOGIN, url: `${base}/api/v1/auth/login` },
      setupOn: true,
      setup: {
        method: 'POST',
        url: `${base}/api/v1/chats`,
        bodyTemplate: '{}',
        extract: [{ key: 'conversation_id', value: 'id' }],
      },
    }),
  },
];

/** Wizard only: pick a preset to pre-fill the form. Keeps the login username and password if already typed. */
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
      <div className="grid gap-2 sm:grid-cols-3">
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

export function toConnector(d: ConnectorDraft): Connector {
  return {
    url: d.url.trim(),
    method: d.method,
    conversation: d.conversation,
    bodyTemplate: d.bodyTemplate,
    responsePath: d.responsePath.trim(),
    headers: Object.fromEntries(
      d.headers.filter((h) => h.key.trim()).map((h) => [h.key.trim(), h.value]),
    ),
    ...(d.timeoutMs.trim() ? { timeoutMs: Number(d.timeoutMs) } : {}),
    ...(d.responseMode === 'sse' ? { stream: { format: 'sse' as const, ...d.stream } } : {}),
    ...(d.loginOn
      ? {
          login: {
            method: 'POST' as const,
            headers: { 'Content-Type': 'application/json' },
            ...d.login,
            url: d.login.url.trim(),
          },
        }
      : {}),
    ...(d.setupOn
      ? {
          setup: {
            method: d.setup.method,
            url: d.setup.url.trim(),
            headers: { 'Content-Type': 'application/json' },
            bodyTemplate: d.setup.bodyTemplate,
            extract: Object.fromEntries(
              d.setup.extract
                .filter((e) => e.key.trim() && e.value.trim())
                .map((e) => [e.key.trim(), e.value.trim()]),
            ),
          },
        }
      : {}),
  };
}

/** Login credentials to send, or undefined when the login step is off or they were left blank. */
export function toLoginCredentials(
  d: ConnectorDraft,
): { username: string; password: string } | undefined {
  if (!d.loginOn || !d.username.trim() || !d.password) return undefined;
  return { username: d.username.trim(), password: d.password };
}

export function toSecrets(d: ConnectorDraft): Record<string, string> {
  return Object.fromEntries(
    d.secrets.filter((h) => h.key.trim() && h.value.trim()).map((h) => [h.key.trim(), h.value]),
  );
}

function KvEditor({
  rows,
  onChange,
  secret,
  addLabel,
}: {
  rows: KV[];
  onChange: (r: KV[]) => void;
  secret?: boolean;
  addLabel: string;
}) {
  const [shown, setShown] = useState<Record<number, boolean>>({});
  const set = (i: number, patch: Partial<KV>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <Input
            className="w-2/5 font-mono text-xs"
            placeholder="Header name"
            value={r.key}
            onChange={(e) => set(i, { key: e.target.value })}
          />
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
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
            aria-label="Remove header"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onChange([...rows, { key: '', value: '' }])}
      >
        <Plus className="h-3.5 w-3.5" /> {addLabel}
      </Button>
    </div>
  );
}

function StepPanel({
  title,
  description,
  on,
  onToggle,
  children,
}: {
  title: string;
  description: string;
  on: boolean;
  onToggle: (v: boolean) => void;
  children: ReactNode;
}) {
  return (
    <FormSection
      title={title}
      description={description}
      aside={<Switch checked={on} onChange={onToggle} label={on ? 'On' : 'Off'} />}
    >
      {on ? (
        children
      ) : (
        <p className="pt-1 text-sm text-faint">Off. Turn it on if your chatbot needs it.</p>
      )}
    </FormSection>
  );
}

export function ConnectorForm({
  value,
  onChange,
  errors = {},
  storedSecretNames,
  replaceSecrets,
  onReplaceSecrets,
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
  /** Setup page: the stored login username (password never comes back). */
  storedLoginUsername?: string | null;
  replaceLogin?: boolean;
  onReplaceLogin?: (v: boolean) => void;
}) {
  const set = (patch: Partial<ConnectorDraft>) => onChange({ ...value, ...patch });
  const editingStored = storedSecretNames !== undefined;
  // The sign-in step, setup request and headers fold away: most chatbots need none of them, and a
  // first-time user starts from the chat address. They open when on or when one has an error.
  // Content-Type is set for everyone; only other headers are worth mentioning.
  const extraHeaders = value.headers.filter(
    (h) => h.key.trim() && h.key.trim().toLowerCase() !== 'content-type',
  ).length;
  const advancedSummary = [
    value.loginOn && 'sign-in on',
    value.setupOn && 'setup request on',
    extraHeaders > 0 && `${extraHeaders} extra ${extraHeaders === 1 ? 'header' : 'headers'}`,
  ]
    .filter(Boolean)
    .join(', ');
  const advancedOpen = Object.keys(errors).some((k) =>
    /^connector\.(login|setup|headers|secretHeaders)/.test(k),
  );
  const extracted = value.setupOn
    ? value.setup.extract.map((e) => e.key.trim()).filter(Boolean)
    : [];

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
              onChange={(e) => set({ method: e.target.value as 'POST' | 'PUT' })}
            >
              <option>POST</option>
              <option>PUT</option>
            </Select>
          </Field>
          <Field
            label="Chat endpoint URL"
            error={errors['connector.url']}
            hint={
              extracted.length ? (
                <>
                  Can use {extracted.map((x) => `{{${x}}}`).join(', ')}, e.g. /chats/{'{{'}
                  {extracted[0]}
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
                  'rounded-md border px-3 py-2 text-left text-sm capitalize transition-colors',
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

        <Field
          label="Request body template"
          error={errors['connector.bodyTemplate']}
          hint={
            <>
              Placeholders: <code className="text-fg">{'{{prompt}}'}</code> (inside quotes),{' '}
              <code className="text-fg">{'{{messages}}'}</code> (no quotes, becomes a JSON array),{' '}
              <code className="text-fg">{'{{session_id}}'}</code>
              {extracted.map((x) => (
                <span key={x}>
                  , <code className="text-fg">{`{{${x}}}`}</code>
                </span>
              ))}
              .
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
      </FormSection>

      <FormSection title="Reply" description="How Adverix reads the chatbot's answer.">
        <Field label="Reply format">
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['json', 'JSON response', 'One JSON body; the reply is read at a path.'],
                ['sse', 'Event stream (SSE)', 'Streamed tokens are joined into one reply.'],
              ] as const
            ).map(([mode, label, help]) => (
              <button
                key={mode}
                type="button"
                onClick={() => set({ responseMode: mode })}
                className={cn(
                  'flex items-start gap-2 rounded-md border px-3 py-2 text-left transition-colors',
                  value.responseMode === mode
                    ? 'border-accent bg-accent/10'
                    : 'border-line hover:border-faint',
                )}
              >
                {mode === 'sse' && <Radio className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />}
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
            <Field
              label="Reply path"
              error={errors['connector.responsePath']}
              hint='Dot path to the reply text, e.g. "reply" or "choices.0.message.content". Empty = whole body.'
            >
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
              label="Text path in each event"
              hint='Where the text is in each event&apos;s JSON data, e.g. "content" or "choices.0.delta.content". Empty = raw data.'
            >
              <Input
                className="font-mono text-xs"
                value={value.stream.textPath}
                onChange={(e) => set({ stream: { ...value.stream, textPath: e.target.value } })}
              />
            </Field>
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
            <Field
              label="Timeout (ms)"
              optional
              hint="Whole stream must finish within this. Default 30000."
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
      </FormSection>

      <details open={advancedOpen} className="group/adv border-t border-line">
        <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 py-5 [&::-webkit-details-marker]:hidden">
          <ChevronRight className="h-4 w-4 text-muted transition-transform group-open/adv:rotate-90" />
          <span className="text-lg font-semibold tracking-tight">Advanced</span>
          <span className="text-sm text-muted">
            Sign-in, conversation setup and extra headers
            {advancedSummary ? `: ${advancedSummary}` : '. Only some chatbots need these.'}
          </span>
        </summary>
        <StepPanel
          title="Login step"
          description="For bots that need a token: Adverix signs in first, reads the token and sends it on every request. It signs in again on a 401."
          on={value.loginOn}
          onToggle={(loginOn) => set({ loginOn })}
        >
          <Field label="Login URL" error={errors['connector.login.url']}>
            <Input
              className="font-mono text-xs"
              placeholder="http://localhost:8080/api/v1/auth/login"
              value={value.login.url}
              onChange={(e) => set({ login: { ...value.login, url: e.target.value } })}
            />
          </Field>
          <Field
            label="Login body"
            hint={
              <>
                POSTed as JSON. Use <code className="text-fg">{'{{username}}'}</code> and{' '}
                <code className="text-fg">{'{{password}}'}</code>.
              </>
            }
          >
            <Textarea
              className="min-h-[84px] font-mono text-xs"
              spellCheck={false}
              value={value.login.bodyTemplate}
              onChange={(e) => set({ login: { ...value.login, bodyTemplate: e.target.value } })}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Token path" hint="Where the token is in the reply.">
              <Input
                className="font-mono text-xs"
                value={value.login.tokenPath}
                onChange={(e) => set({ login: { ...value.login, tokenPath: e.target.value } })}
              />
            </Field>
            <Field label="Send as header">
              <Input
                className="font-mono text-xs"
                value={value.login.headerName}
                onChange={(e) => set({ login: { ...value.login, headerName: e.target.value } })}
              />
            </Field>
            <Field label="Value prefix">
              <Input
                className="font-mono text-xs"
                value={value.login.headerPrefix}
                onChange={(e) => set({ login: { ...value.login, headerPrefix: e.target.value } })}
              />
            </Field>
          </div>
          {storedLoginUsername !== undefined && !replaceLogin ? (
            <div className="flex items-center gap-3 rounded-md border border-line px-3 py-2 text-sm">
              <KeyRound className="h-4 w-4 shrink-0 text-accent" />
              {storedLoginUsername ? (
                <span className="min-w-0">
                  Signs in as{' '}
                  <span className="break-all font-mono text-xs">{storedLoginUsername}</span> ·
                  password stored encrypted
                </span>
              ) : (
                <span className="text-crit">No credentials stored yet.</span>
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
              <Field label="Username / email" hint="Use a dedicated test account.">
                <Input
                  autoComplete="off"
                  value={value.username}
                  onChange={(e) => set({ username: e.target.value })}
                />
              </Field>
              <Field label="Password" hint="Encrypted at rest, never shown again.">
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={value.password}
                  onChange={(e) => set({ password: e.target.value })}
                />
              </Field>
            </div>
          )}
        </StepPanel>

        <StepPanel
          title="Setup request"
          description="Runs once before each attack, e.g. to create a fresh conversation. Values from its reply fill placeholders in the message URL or body."
          on={value.setupOn}
          onToggle={(setupOn) => set({ setupOn })}
        >
          <div className="grid gap-4 sm:grid-cols-[110px_1fr]">
            <Field label="Method">
              <Select
                value={value.setup.method}
                onChange={(e) =>
                  set({
                    setup: { ...value.setup, method: e.target.value as 'POST' | 'PUT' | 'GET' },
                  })
                }
              >
                <option>POST</option>
                <option>PUT</option>
                <option>GET</option>
              </Select>
            </Field>
            <Field label="Setup URL" error={errors['connector.setup.url']}>
              <Input
                className="font-mono text-xs"
                placeholder="http://localhost:8080/api/v1/chats"
                value={value.setup.url}
                onChange={(e) => set({ setup: { ...value.setup, url: e.target.value } })}
              />
            </Field>
          </div>
          {value.setup.method !== 'GET' && (
            <Field label="Setup body">
              <Textarea
                className="min-h-[60px] font-mono text-xs"
                spellCheck={false}
                value={value.setup.bodyTemplate}
                onChange={(e) => set({ setup: { ...value.setup, bodyTemplate: e.target.value } })}
              />
            </Field>
          )}
          <Field
            label="Read from the reply"
            hint={
              <>
                Placeholder name → dot path in the JSON reply.{' '}
                <code className="text-fg">conversation_id</code> ←{' '}
                <code className="text-fg">id</code> makes{' '}
                <code className="text-fg">{'{{conversation_id}}'}</code> available.
              </>
            }
          >
            <div className="space-y-2">
              {value.setup.extract.map((e, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    className="w-2/5 font-mono text-xs"
                    placeholder="conversation_id"
                    value={e.key}
                    onChange={(ev) =>
                      set({
                        setup: {
                          ...value.setup,
                          extract: value.setup.extract.map((x, j) =>
                            j === i ? { ...x, key: ev.target.value } : x,
                          ),
                        },
                      })
                    }
                  />
                  <span className="text-faint">←</span>
                  <Input
                    className="flex-1 font-mono text-xs"
                    placeholder="id"
                    value={e.value}
                    onChange={(ev) =>
                      set({
                        setup: {
                          ...value.setup,
                          extract: value.setup.extract.map((x, j) =>
                            j === i ? { ...x, value: ev.target.value } : x,
                          ),
                        },
                      })
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Remove"
                    onClick={() =>
                      set({
                        setup: {
                          ...value.setup,
                          extract: value.setup.extract.filter((_, j) => j !== i),
                        },
                      })
                    }
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              {value.setup.extract.length < 5 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    set({
                      setup: {
                        ...value.setup,
                        extract: [...value.setup.extract, { key: '', value: '' }],
                      },
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add value
                </Button>
              )}
            </div>
          </Field>
        </StepPanel>

        <FormSection
          title="Headers"
          description="Sent with every request. Credentials go under secret headers, which are encrypted."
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
            <div className="mb-3 flex items-center gap-2 text-sm font-medium">
              <KeyRound className="h-4 w-4 text-accent" /> Secret headers
            </div>
            <p className="mb-3 text-xs text-muted">
              Encrypted at rest (AES-256-GCM) and never shown again or returned by the API. Only
              header names are visible after saving.
            </p>
            {editingStored && !replaceSecrets ? (
              <div className="flex flex-wrap items-center gap-2">
                {storedSecretNames!.length ? (
                  storedSecretNames!.map((n) => (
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
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onReplaceSecrets?.(true)}
                >
                  Replace
                </Button>
              </div>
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
        </FormSection>
      </details>
    </div>
  );
}
