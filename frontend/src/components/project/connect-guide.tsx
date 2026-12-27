'use client';

import {
  ChevronRight,
  ClipboardPaste,
  FileCode2,
  KeyRound,
  LayoutTemplate,
  PencilLine,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';

import { Field, Input, Select, Textarea } from '@/components/ui/form';
import type { Connector } from '@/lib/types';
import { cn } from '@/lib/utils';

import {
  BEFORE_CHAT_TEMPLATES,
  BODY_PRESETS,
  SIGN_IN_TEMPLATES,
  baseOf,
  savedNames,
  toLoginCredentials,
  usesLogin,
  type ConnectorDraft,
} from './connector-draft';
import { PresetPicker, ReplyFields } from './connector-form';
import { KvEditor } from './kv-editor';
import { OpenApiImport } from './openapi-import';
import { RequestImport } from './request-import';
import { ExtractEditor, StepList } from './step-editor';

export type StartFrom = 'curl' | 'preset' | 'openapi' | 'manual';

/** The five Connect questions, as the step list and the footer name them. */
export const CONNECT_QUESTIONS = [
  'How to set up',
  'Where to send',
  'Sign-in',
  'Memory',
  'Test',
] as const;

/** Why each question is asked, for the side panel. */
export const CONNECT_WHY: string[][] = [
  [
    'Every chatbot API is shaped differently. A request copied from your browser tells Provvex its exact shape in one go.',
    'Every field stays editable, whichever way you start.',
  ],
  [
    'This is the door every attack goes through: Provvex puts each attack message into this request.',
    'Use the chat endpoint, not a health check.',
  ],
  [
    'If people must log in before chatting, Provvex has to log in too, or every message is refused and the results mean nothing.',
    'Use an account made for testing. Its password is encrypted and never shown again.',
  ],
  [
    'Some attacks take several messages. They only work if the whole attack stays in one conversation.',
    'Not sure? Keep the choice: the test checks whether the bot remembers.',
  ],
  [
    'If the test passes here, campaigns will reach your chatbot the same way.',
    'Campaigns launch only after a test passes.',
  ],
];

/** Whether the current question is answered well enough to go on. */
export function connectQuestionReady(d: ConnectorDraft, q: number): boolean {
  if (q === 1)
    return /^https?:\/\/.+/.test(d.url.trim()) && (d.method === 'GET' || !!d.bodyTemplate.trim());
  if (q === 2) return !usesLogin(d) || Boolean(toLoginCredentials(d));
  return true;
}

/** What the next question still needs, in plain words. */
export function connectQuestionNeeds(q: number): string {
  if (q === 1)
    return 'Enter the chat address (starting with http:// or https://) and the message body.';
  if (q === 2) return 'Enter the test account’s username and password.';
  return '';
}

/** A big selectable answer: title, one line of help, and an optional badge. */
function Choice({
  selected,
  onClick,
  title,
  help,
  badge,
  icon: Icon,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  help: string;
  badge?: ReactNode;
  icon?: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'flex min-h-[44px] w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors',
        selected ? 'border-accent bg-accent/10' : 'border-line hover:border-faint',
      )}
    >
      {Icon && (
        <Icon
          className={cn('mt-0.5 h-5 w-5 shrink-0', selected ? 'text-accent' : 'text-muted')}
          aria-hidden
        />
      )}
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-base font-semibold">{title}</span>
          {badge}
        </span>
        <span className="mt-0.5 block text-sm text-muted">{help}</span>
        {children}
      </span>
    </button>
  );
}

function Question({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mb-6">
      <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
      <p className="mt-1.5 max-w-3xl text-base leading-relaxed text-muted">{children}</p>
    </div>
  );
}

/** A folded group of optional fields; opens by itself when it already holds something. */
function More({
  title,
  summary,
  open,
  children,
}: {
  title: string;
  summary: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open} className="group/more rounded-xl border border-line">
      <summary className="flex min-h-[44px] cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-4 w-4 text-muted transition-transform group-open/more:rotate-90" />
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted">{summary}</span>
      </summary>
      <div className="space-y-4 border-t border-line p-4">{children}</div>
    </details>
  );
}

const TAG: Record<string, { label: string; tone: 'accent' | 'signal' | 'muted' }> = {
  prompt: { label: 'attack message', tone: 'accent' },
  messages: { label: 'conversation so far', tone: 'accent' },
  session_id: { label: 'chat id', tone: 'signal' },
  username: { label: 'username', tone: 'muted' },
  password: { label: 'password', tone: 'muted' },
};

/** The body template with each {{placeholder}} drawn as a named tag, so nobody has to read template syntax. */
function TaggedBody({ text }: { text: string }) {
  const parts = text.split(/(\{\{\s*[^}]+?\s*\}\})/g);
  return (
    <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-raised/60 px-4 py-3 font-mono text-xs leading-6">
      {parts.map((p, i) => {
        const m = /^\{\{\s*([^}]+?)\s*\}\}$/.exec(p);
        if (!m) return <span key={i}>{p}</span>;
        const name = m[1];
        const tag = TAG[name] ?? {
          label: name.startsWith('secret.') ? `secret ${name.slice(7)}` : `saved ${name}`,
          tone: name.startsWith('secret.') ? 'muted' : 'signal',
        };
        return (
          <span
            key={i}
            title={`{{${name}}}`}
            className={cn(
              'mx-0.5 inline-block rounded-md border px-1.5 font-sans text-[13px] font-semibold leading-5',
              tag.tone === 'accent' && 'border-accent/40 bg-accent/10 text-accent',
              tag.tone === 'signal' && 'border-signal/40 bg-signal/10 text-signal',
              tag.tone === 'muted' && 'border-line bg-surface text-muted',
            )}
          >
            {tag.label}
          </span>
        );
      })}
    </pre>
  );
}

const CONVERSATION: [Connector['conversation'], string, string][] = [
  [
    'session',
    'It keeps the chat itself',
    'Provvex sends one message at a time, with a chat id or a cookie.',
  ],
  ['history', 'I send the whole chat', 'Every message carries the conversation so far.'],
  ['single', 'Every message is separate', 'It remembers nothing between messages.'],
];

/**
 * The wizard's Connect step as five plain questions: how to start, where messages go, sign-in,
 * memory, then a test. It edits the same draft as the full connection form on Project Setup.
 */
export function ConnectGuide({
  question,
  value,
  onChange,
  startFrom,
  onStartFrom,
  errors = {},
  test,
}: {
  question: number;
  value: ConnectorDraft;
  onChange: (d: ConnectorDraft) => void;
  startFrom: StartFrom;
  onStartFrom: (s: StartFrom) => void;
  errors?: Record<string, string>;
  /** The test button and its result, owned by the page. */
  test: ReactNode;
}) {
  const set = (patch: Partial<ConnectorDraft>) => onChange({ ...value, ...patch });
  const [rawBody, setRawBody] = useState(false);
  const [wantsLogin, setWantsLogin] = useState(value.signIn.length > 0);
  const loginOn = wantsLogin || value.signIn.length > 0;
  const base = baseOf(value.url);
  const secretHeaderNames = value.secrets.filter((s) => s.key.trim()).map((s) => s.key.trim());
  const extraHeaders = value.headers.filter(
    (h) => h.key.trim() && h.key.trim().toLowerCase() !== 'content-type',
  ).length;

  if (question === 0)
    return (
      <div>
        <Question title="How do you want to set up the connection?">
          Provvex needs to know how your chatbot receives a message and sends back its reply. Pick
          the easiest way you have. You can change anything afterwards.
        </Question>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice
            selected={startFrom === 'curl'}
            onClick={() => onStartFrom('curl')}
            icon={ClipboardPaste}
            title="Paste a request from your browser"
            help="Copy one chat request as cURL. Provvex fills in the rest."
            badge={
              <span className="rounded-full bg-ok/10 px-2 py-0.5 text-xs font-semibold text-ok">
                Fastest
              </span>
            }
          />
          <Choice
            selected={startFrom === 'preset'}
            onClick={() => onStartFrom('preset')}
            icon={LayoutTemplate}
            title="Start from a common app type"
            help="OpenAI-compatible, simple JSON chat, login + streaming, Ollama."
          />
          <Choice
            selected={startFrom === 'openapi'}
            onClick={() => onStartFrom('openapi')}
            icon={FileCode2}
            title="Import a Swagger / OpenAPI file"
            help="Upload or paste the API description and pick the chat endpoint."
          />
          <Choice
            selected={startFrom === 'manual'}
            onClick={() => onStartFrom('manual')}
            icon={PencilLine}
            title="Fill it in myself"
            help="The next questions walk through each part."
          />
        </div>
        {startFrom !== 'manual' && (
          <div className="mt-5 rounded-xl border border-line bg-raised/40 p-4 sm:p-5">
            {startFrom === 'curl' && <RequestImport value={value} onChange={(d) => onChange(d)} />}
            {startFrom === 'preset' && <PresetPicker value={value} onChange={onChange} bare />}
            {startFrom === 'openapi' && <OpenApiImport value={value} onChange={onChange} />}
          </div>
        )}
      </div>
    );

  if (question === 1)
    return (
      <div className="space-y-5">
        <Question title="Where should Provvex send each message?">
          The address your chatbot answers chat messages on, and what one message looks like.
        </Question>
        <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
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
            label="Chat address"
            error={errors['connector.url']}
            hint={
              value.method === 'GET'
                ? 'A GET request has no body: put the message in the address, e.g. ?q={{prompt}}.'
                : 'The endpoint that answers chat messages, not a health check.'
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
        {value.method !== 'GET' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold">What each message looks like</span>
              <button
                type="button"
                className="min-h-[32px] text-sm font-semibold text-accent hover:underline"
                onClick={() => setRawBody((v) => !v)}
              >
                {rawBody ? 'Show the preview' : 'Edit the body'}
              </button>
            </div>
            {rawBody ? (
              <Field
                label="Request body"
                error={errors['connector.bodyTemplate']}
                hint={
                  <>
                    Write <code className="text-fg">{'{{prompt}}'}</code> where the attack message
                    goes (inside quotes in JSON), <code className="text-fg">{'{{messages}}'}</code>{' '}
                    for the whole conversation (no quotes),{' '}
                    <code className="text-fg">{'{{session_id}}'}</code> for a fresh chat id,{' '}
                    <code className="text-fg">{'{{secret.NAME}}'}</code> for a secret value
                    {savedNames(value).map((x) => (
                      <span key={x}>
                        , <code className="text-fg">{`{{${x}}}`}</code>
                      </span>
                    ))}
                    .
                  </>
                }
              >
                <Textarea
                  className="min-h-[140px] font-mono text-xs"
                  value={value.bodyTemplate}
                  onChange={(e) => set({ bodyTemplate: e.target.value })}
                  spellCheck={false}
                />
              </Field>
            ) : (
              <>
                <TaggedBody text={value.bodyTemplate || ' '} />
                <p className="text-sm text-muted">
                  Provvex puts each attack where you see{' '}
                  <span className="font-semibold text-accent">attack message</span>
                  {/\{\{\s*session_id\s*\}\}/.test(value.bodyTemplate) && (
                    <>
                      , and a fresh <span className="font-semibold text-signal">chat id</span> for
                      every attack
                    </>
                  )}
                  .
                </p>
                {errors['connector.bodyTemplate'] && (
                  <p className="text-sm text-crit">{errors['connector.bodyTemplate']}</p>
                )}
              </>
            )}
          </div>
        )}
        <More
          title="Headers and keys"
          summary={
            [
              extraHeaders && `${extraHeaders} header${extraHeaders === 1 ? '' : 's'}`,
              secretHeaderNames.length && `secret: ${secretHeaderNames.join(', ')}`,
              value.secretValues.some((s) => s.key.trim()) && 'secret values',
            ]
              .filter(Boolean)
              .join(' · ') || 'Only if your API needs extra headers or an API key.'
          }
          open={Boolean(errors.secretHeaders || errors.secretValues)}
        >
          <Field
            label="Headers"
            hint="Sent with every message, stored in plain text. Put keys and tokens below instead."
          >
            <KvEditor
              rows={value.headers}
              onChange={(headers) => set({ headers })}
              addLabel="Add header"
            />
          </Field>
          <Field
            label="Secret headers"
            error={errors.secretHeaders}
            hint="Sent like headers, but encrypted and never shown again. A token from a pasted request lands here."
          >
            <KvEditor
              rows={value.secrets}
              onChange={(secrets) => set({ secrets })}
              secret
              addLabel="Add secret header"
            />
          </Field>
          <Field
            label="Secret values"
            error={errors.secretValues}
            hint="Named secrets you can use anywhere as {{secret.NAME}}, e.g. an API key in the address. Encrypted."
          >
            <KvEditor
              rows={value.secretValues}
              onChange={(secretValues) => set({ secretValues })}
              secret
              addLabel="Add secret value"
              keyPlaceholder="Name, e.g. api_key"
              valuePlaceholder="Value"
            />
          </Field>
        </More>
      </div>
    );

  if (question === 2)
    return (
      <div className="space-y-5">
        <Question title="Does the chatbot need a sign-in?">
          If people have to log in before chatting, Provvex logs in the same way with a test
          account, once per test, before any message.
        </Question>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice
            selected={!loginOn}
            onClick={() => {
              setWantsLogin(false);
              if (value.signIn.length) set({ signIn: [], authHeaders: [] });
            }}
            title="No, it doesn't need a login"
            help={
              secretHeaderNames.length
                ? `Your saved ${secretHeaderNames.join(', ')} header goes with every message.`
                : 'Messages are sent straight away.'
            }
          />
          <Choice
            selected={loginOn}
            onClick={() => setWantsLogin(true)}
            title="Yes, it needs a login"
            help="Provvex signs in first, then chats."
          />
        </div>
        {loginOn && (
          <div className="space-y-4 rounded-xl border border-line p-4 sm:p-5">
            <div>
              <div className="text-sm font-semibold">How does it sign in?</div>
              <p className="mb-3 mt-0.5 text-sm text-muted">
                Pick the closest one. Each is a request Provvex sends before chatting; values and
                cookies it gets are hidden in every log.
              </p>
              <StepList
                kind="signIn"
                value={value}
                onChange={onChange}
                templates={SIGN_IN_TEMPLATES}
                base={base}
              />
            </div>
            {usesLogin(value) && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Test account username or email"
                  error={errors['loginCredentials.username']}
                  hint="Use an account made for testing."
                >
                  <Input
                    autoComplete="off"
                    value={value.username}
                    onChange={(e) => set({ username: e.target.value })}
                  />
                </Field>
                <Field
                  label="Password"
                  error={errors['loginCredentials.password']}
                  hint="Encrypted, never shown again."
                >
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={value.password}
                    onChange={(e) => set({ password: e.target.value })}
                  />
                </Field>
              </div>
            )}
            {value.signIn.length > 0 && (
              <Field
                label="Send after sign-in"
                optional
                hint="Headers added to every message once signed in, e.g. Authorization: Bearer {{access_token}}."
              >
                <KvEditor
                  rows={value.authHeaders}
                  onChange={(authHeaders) => set({ authHeaders })}
                  addLabel="Add header"
                />
              </Field>
            )}
          </div>
        )}
        {!loginOn && secretHeaderNames.length > 0 && (
          <p className="flex items-start gap-2 text-sm text-muted">
            <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden />A fixed token is
            enough if it doesn&apos;t expire during a campaign. If it does, choose &ldquo;Yes&rdquo;
            so Provvex can get a fresh one.
          </p>
        )}
      </div>
    );

  if (question === 3)
    return (
      <div className="space-y-5">
        <Question title="Does it remember earlier messages?">
          Some attacks take several messages, so each attack must stay in one conversation. Not
          sure? Keep the choice below: the test checks whether the bot remembers.
        </Question>
        <div className="grid gap-3 lg:grid-cols-3">
          {CONVERSATION.map(([mode, title, help]) => (
            <Choice
              key={mode}
              selected={value.conversation === mode}
              onClick={() => {
                // Swap the body only while it is still an untouched preset.
                const isPreset = Object.values(BODY_PRESETS).includes(value.bodyTemplate);
                set({
                  conversation: mode,
                  ...(isPreset ? { bodyTemplate: BODY_PRESETS[mode] } : {}),
                });
              }}
              title={title}
              help={help}
            />
          ))}
        </div>
        {value.conversation === 'session' && (
          <div className="space-y-3">
            <More
              title="It needs a new chat created first"
              summary={
                value.beforeChat.length
                  ? `${value.beforeChat.length} step${value.beforeChat.length === 1 ? '' : 's'} before each chat`
                  : 'For apps where you press “New chat” before the first message.'
              }
              open={value.beforeChat.length > 0}
            >
              <p className="text-sm text-muted">
                Runs once for every new chat, before its first message. Each attack gets its own
                chat.
              </p>
              <StepList
                kind="beforeChat"
                value={value}
                onChange={onChange}
                templates={BEFORE_CHAT_TEMPLATES}
                base={base}
              />
            </More>
            <More
              title="It hands out a chat id in its reply"
              summary={
                value.replyExtract.length
                  ? `${value.replyExtract.length} value${value.replyExtract.length === 1 ? '' : 's'} saved from replies`
                  : 'For apps that return a conversation id with the first answer.'
              }
              open={value.replyExtract.length > 0}
            >
              <p className="text-sm text-muted">
                Saved after each reply and sent with the next message. Empty until the first reply.
              </p>
              <ExtractEditor
                rows={value.replyExtract}
                onChange={(replyExtract) => set({ replyExtract })}
                max={5}
              />
            </More>
          </div>
        )}
      </div>
    );

  return (
    <div className="space-y-6">
      <Question title="Send a test message">
        Provvex signs in if needed and sends up to 3 harmless messages, then shows what came back.
        Nothing else is sent until you launch a campaign.
      </Question>
      {test}
      <More
        title="Where the answer is in the reply"
        summary={
          value.responseMode === 'json'
            ? value.responsePath
              ? `Read from ${value.responsePath}`
              : 'The whole reply'
            : value.responseMode === 'sse'
              ? 'A stream of events'
              : 'JSON lines'
        }
        open={Boolean(errors['connector.responsePath'] || errors['connector.responseRegex'])}
      >
        <p className="text-sm text-muted">
          The test usually finds this for you: pick the answer it shows. Change it here if the reply
          looks wrong.
        </p>
        <ReplyFields value={value} onChange={onChange} errors={errors} />
      </More>
    </div>
  );
}
