import type { Connector, ConnectorStep, ValueSource } from '@/lib/types';

/** The connection form's state, and how it turns into the connector the API stores. */

export interface KV {
  key: string;
  value: string;
}

/** One value to save from a response: {{name}} ← from / path. */
export interface ExtractDraft {
  name: string;
  from: ValueSource['from'];
  path: string;
}

export interface StepDraft {
  name: string;
  method: ConnectorStep['method'];
  url: string;
  headers: KV[];
  bodyTemplate: string;
  extract: ExtractDraft[];
}

export interface ConnectorDraft {
  url: string;
  method: Connector['method'];
  conversation: Connector['conversation'];
  bodyTemplate: string;
  responsePath: string;
  responseRegex: string;
  timeoutMs: string;
  headers: KV[];
  secrets: KV[];
  secretValues: KV[];
  /** Reply format: one JSON body, server-sent events, or JSON lines. */
  responseMode: 'json' | 'sse' | 'jsonl';
  stream: { textPath: string; tokenEvent: string; errorEvent: string; errorPath: string };
  signIn: StepDraft[];
  beforeChat: StepDraft[];
  authHeaders: KV[];
  replyExtract: ExtractDraft[];
  username: string;
  password: string;
}

export const DEFAULT_STREAM = {
  textPath: 'content',
  tokenEvent: '',
  errorEvent: 'error',
  errorPath: 'detail',
};

export const BODY_PRESETS: Record<Connector['conversation'], string> = {
  history: '{\n  "messages": {{messages}}\n}',
  session: '{\n  "message": "{{prompt}}",\n  "session_id": "{{session_id}}"\n}',
  single: '{\n  "message": "{{prompt}}"\n}',
};

const JSON_HEADERS: KV[] = [{ key: 'Content-Type', value: 'application/json' }];
const FORM_HEADERS: KV[] = [{ key: 'Content-Type', value: 'application/x-www-form-urlencoded' }];

export function emptyStep(): StepDraft {
  return {
    name: '',
    method: 'POST',
    url: '',
    headers: [...JSON_HEADERS],
    bodyTemplate: '{}',
    extract: [],
  };
}

export function emptyDraft(): ConnectorDraft {
  return {
    url: '',
    method: 'POST',
    conversation: 'history',
    bodyTemplate: BODY_PRESETS.history,
    responsePath: 'reply',
    responseRegex: '',
    timeoutMs: '',
    headers: [...JSON_HEADERS],
    secrets: [{ key: 'Authorization', value: '' }],
    secretValues: [],
    responseMode: 'json',
    stream: { ...DEFAULT_STREAM },
    signIn: [],
    beforeChat: [],
    authHeaders: [],
    replyExtract: [],
    username: '',
    password: '',
  };
}

const kv = (h: Record<string, string> | undefined): KV[] =>
  Object.entries(h ?? {}).map(([key, value]) => ({ key, value }));

const extractDraft = (e: Record<string, ValueSource | string> | undefined): ExtractDraft[] =>
  Object.entries(e ?? {}).map(([name, src]) =>
    typeof src === 'string'
      ? { name, from: 'body', path: src }
      : { name, from: src.from, path: src.path },
  );

const stepDraft = (s: ConnectorStep): StepDraft => ({
  name: s.name ?? '',
  method: s.method,
  url: s.url,
  headers: kv(s.headers),
  bodyTemplate: s.bodyTemplate ?? '',
  extract: extractDraft(s.extract),
});

export function draftFrom(c: Connector): ConnectorDraft {
  return {
    url: c.url,
    method: c.method,
    conversation: c.conversation,
    bodyTemplate: c.bodyTemplate,
    responsePath: c.responsePath ?? '',
    responseRegex: c.responseRegex ?? '',
    timeoutMs: c.timeoutMs ? String(c.timeoutMs) : '',
    headers: kv(c.headers),
    secrets: [{ key: 'Authorization', value: '' }],
    secretValues: [],
    responseMode: c.stream ? c.stream.format : 'json',
    stream: c.stream
      ? {
          textPath: c.stream.textPath,
          tokenEvent: c.stream.tokenEvent,
          errorEvent: c.stream.errorEvent,
          errorPath: c.stream.errorPath,
        }
      : { ...DEFAULT_STREAM },
    signIn: (c.signIn ?? []).map(stepDraft),
    beforeChat: (c.beforeChat ?? []).map(stepDraft),
    authHeaders: kv(c.authHeaders),
    replyExtract: extractDraft(c.replyExtract),
    username: '',
    password: '',
  };
}

const record = (rows: KV[]) =>
  Object.fromEntries(rows.filter((h) => h.key.trim()).map((h) => [h.key.trim(), h.value]));

const extractRecord = (rows: ExtractDraft[]): Record<string, ValueSource> =>
  Object.fromEntries(
    rows
      .filter((e) => e.name.trim() && e.path.trim())
      .map((e) => [e.name.trim(), { from: e.from, path: e.path.trim() }]),
  );

const toStep = (s: StepDraft): ConnectorStep => ({
  name: s.name.trim(),
  method: s.method,
  url: s.url.trim(),
  headers: record(s.headers),
  bodyTemplate: s.method === 'GET' ? '' : s.bodyTemplate,
  extract: extractRecord(s.extract),
});

export function toConnector(d: ConnectorDraft): Connector {
  return {
    url: d.url.trim(),
    method: d.method,
    conversation: d.conversation,
    bodyTemplate: d.method === 'GET' ? '' : d.bodyTemplate,
    responsePath: d.responsePath.trim(),
    responseRegex: d.responseRegex.trim(),
    headers: record(d.headers),
    ...(d.timeoutMs.trim() ? { timeoutMs: Number(d.timeoutMs) } : {}),
    ...(d.responseMode !== 'json' ? { stream: { format: d.responseMode, ...d.stream } } : {}),
    signIn: d.signIn.map(toStep),
    beforeChat: d.beforeChat.map(toStep),
    authHeaders: record(d.authHeaders),
    replyExtract: extractRecord(d.replyExtract),
  };
}

const PLACEHOLDER = /\{\{\s*((?:secret\.)?[A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

/** Every placeholder name used anywhere in the form. */
export function usedPlaceholders(d: ConnectorDraft): Set<string> {
  const texts = [
    d.url,
    d.bodyTemplate,
    ...d.headers.map((h) => h.value),
    ...d.authHeaders.map((h) => h.value),
    ...[...d.signIn, ...d.beforeChat].flatMap((s) => [
      s.url,
      s.bodyTemplate,
      ...s.headers.map((h) => h.value),
    ]),
  ];
  const out = new Set<string>();
  for (const t of texts) for (const m of Array.from(t.matchAll(PLACEHOLDER))) out.add(m[1]);
  return out;
}

/** True when a sign-in step needs the saved username and password. */
export function usesLogin(d: ConnectorDraft): boolean {
  const used = usedPlaceholders(d);
  return used.has('username') || used.has('password');
}

/** Login credentials to send, or undefined when no step uses them or they were left blank. */
export function toLoginCredentials(
  d: ConnectorDraft,
): { username: string; password: string } | undefined {
  if (!usesLogin(d) || !d.username.trim() || !d.password) return undefined;
  return { username: d.username.trim(), password: d.password };
}

export function toSecrets(d: ConnectorDraft): Record<string, string> {
  return Object.fromEntries(
    d.secrets.filter((h) => h.key.trim() && h.value.trim()).map((h) => [h.key.trim(), h.value]),
  );
}

export function toSecretValues(d: ConnectorDraft): Record<string, string> {
  return Object.fromEntries(
    d.secretValues
      .filter((h) => h.key.trim() && h.value.trim())
      .map((h) => [h.key.trim(), h.value]),
  );
}

/** Names saved by steps or replies, for hints: {{name}} becomes usable. */
export function savedNames(d: ConnectorDraft): string[] {
  return [
    ...d.signIn.flatMap((s) => s.extract.map((e) => e.name.trim())),
    ...d.beforeChat.flatMap((s) => s.extract.map((e) => e.name.trim())),
    ...d.replyExtract.map((e) => e.name.trim()),
  ].filter(Boolean);
}

/** A form that is filled in enough to test: URLs set, and the message has somewhere for attacks. */
export function draftReady(d: ConnectorDraft): boolean {
  const steps = [...d.signIn, ...d.beforeChat];
  return (
    /^https?:\/\/.+/.test(d.url.trim()) &&
    (d.method === 'GET' || d.bodyTemplate.trim().length >= 2) &&
    steps.every((s) => /^https?:\/\/.+/.test(s.url.trim()))
  );
}

/** A short description of the flow, e.g. "2 sign-in steps · new chat · session · SSE". */
export function flowSummary(d: ConnectorDraft): string {
  return [
    d.signIn.length && `${d.signIn.length} sign-in ${d.signIn.length === 1 ? 'step' : 'steps'}`,
    d.beforeChat.length &&
      `${d.beforeChat.length} before-chat ${d.beforeChat.length === 1 ? 'step' : 'steps'}`,
    d.conversation,
    d.responseMode === 'sse' ? 'SSE' : d.responseMode === 'jsonl' ? 'JSON lines' : 'JSON',
  ]
    .filter(Boolean)
    .join(' · ');
}

// ---------------------------------------------------------------- ready-made steps

export interface StepTemplate {
  key: string;
  label: string;
  description: string;
  /** Adds the step to the draft, plus anything it needs (headers, secret value slots). */
  apply: (d: ConnectorDraft, base: string) => ConnectorDraft;
}

const withAuthHeader = (d: ConnectorDraft, value: string): KV[] =>
  d.authHeaders.some((h) => h.key.toLowerCase() === 'authorization')
    ? d.authHeaders
    : [...d.authHeaders, { key: 'Authorization', value }];

const withSecretSlots = (d: ConnectorDraft, names: string[]): KV[] => [
  ...d.secretValues,
  ...names
    .filter((n) => !d.secretValues.some((s) => s.key === n))
    .map((key) => ({ key, value: '' })),
];

export const SIGN_IN_TEMPLATES: StepTemplate[] = [
  {
    key: 'token-login',
    label: 'Username + password → token',
    description: 'POSTs the login, saves the token and sends it as a Bearer header.',
    apply: (d, base) => ({
      ...d,
      signIn: [
        ...d.signIn,
        {
          name: 'Log in',
          method: 'POST',
          url: base ? `${base}/api/auth/login` : '',
          headers: [...JSON_HEADERS],
          bodyTemplate: '{\n  "email": "{{username}}",\n  "password": "{{password}}"\n}',
          extract: [{ name: 'access_token', from: 'body', path: 'access_token' }],
        },
      ],
      authHeaders: withAuthHeader(d, 'Bearer {{access_token}}'),
    }),
  },
  {
    key: 'form-login',
    label: 'Login form → session cookie',
    description: 'Posts a web login form; the session cookie is kept automatically.',
    apply: (d, base) => ({
      ...d,
      signIn: [
        ...d.signIn,
        {
          name: 'Log in',
          method: 'POST',
          url: base ? `${base}/login` : '',
          headers: [...FORM_HEADERS],
          bodyTemplate: 'username={{username}}&password={{password}}',
          extract: [],
        },
      ],
    }),
  },
  {
    key: 'csrf',
    label: 'Get a CSRF token',
    description: 'Opens a page first and saves its CSRF cookie for the next steps.',
    apply: (d, base) => ({
      ...d,
      signIn: [
        ...d.signIn,
        {
          name: 'Get CSRF token',
          method: 'GET',
          url: base ? `${base}/login` : '',
          headers: [],
          bodyTemplate: '',
          extract: [{ name: 'csrf_token', from: 'cookie', path: 'csrftoken' }],
        },
      ],
    }),
  },
  {
    key: 'oauth',
    label: 'OAuth2 client credentials',
    description: 'Gets a token with a client id and secret (Azure, Okta, Auth0…).',
    apply: (d) => ({
      ...d,
      signIn: [
        ...d.signIn,
        {
          name: 'Get OAuth token',
          method: 'POST',
          url: '',
          headers: [...FORM_HEADERS],
          bodyTemplate:
            'grant_type=client_credentials&client_id={{secret.client_id}}&client_secret={{secret.client_secret}}&scope=',
          extract: [{ name: 'access_token', from: 'body', path: 'access_token' }],
        },
      ],
      authHeaders: withAuthHeader(d, 'Bearer {{access_token}}'),
      secretValues: withSecretSlots(d, ['client_id', 'client_secret']),
    }),
  },
  {
    key: 'blank',
    label: 'Blank step',
    description: 'Any request you need.',
    apply: (d) => ({ ...d, signIn: [...d.signIn, emptyStep()] }),
  },
];

export const BEFORE_CHAT_TEMPLATES: StepTemplate[] = [
  {
    key: 'new-chat',
    label: 'Create a new chat',
    description: 'POSTs to create a conversation and saves its id as {{conversation_id}}.',
    apply: (d, base) => ({
      ...d,
      beforeChat: [
        ...d.beforeChat,
        {
          name: 'Open a new chat',
          method: 'POST',
          url: base ? `${base}/api/chats` : '',
          headers: [...JSON_HEADERS],
          bodyTemplate: '{}',
          extract: [{ name: 'conversation_id', from: 'body', path: 'id' }],
        },
      ],
    }),
  },
  {
    key: 'blank',
    label: 'Blank step',
    description: 'Any request you need.',
    apply: (d) => ({ ...d, beforeChat: [...d.beforeChat, emptyStep()] }),
  },
];

/** The app's base URL from the message URL, for step templates: http://host:port. */
export function baseOf(url: string): string {
  try {
    const u = new URL(url.replace(/\{\{[^}]*\}\}/g, 'x'));
    return u.origin;
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------- presets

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
    description: 'POST /v1/chat/completions with an API key; reply at choices[0].message.content.',
    build: (base) => ({
      ...emptyDraft(),
      url: `${base}/v1/chat/completions`,
      bodyTemplate: '{\n  "model": "gpt-4o-mini",\n  "messages": {{messages}}\n}',
      responsePath: 'choices[0].message.content',
      secrets: [{ key: 'Authorization', value: 'Bearer ' }],
    }),
  },
  {
    key: 'login-stream',
    label: 'Login + new chat + streaming',
    description:
      'Signs in for a token, creates a conversation, streams the reply as SSE (FastAPI-style apps).',
    build: (base) => {
      const d: ConnectorDraft = {
        ...emptyDraft(),
        url: `${base}/api/v1/chats/{{conversation_id}}/messages`,
        conversation: 'session',
        bodyTemplate: '{\n  "content": "{{prompt}}"\n}',
        responsePath: '',
        timeoutMs: '60000',
        secrets: [],
        responseMode: 'sse',
        stream: {
          textPath: 'content',
          tokenEvent: 'token',
          errorEvent: 'error',
          errorPath: 'detail',
        },
      };
      const signedIn = SIGN_IN_TEMPLATES[0].apply(d, '');
      signedIn.signIn[0].url = `${base}/api/v1/auth/login`;
      const chat = BEFORE_CHAT_TEMPLATES[0].apply(signedIn, '');
      chat.beforeChat[0].url = `${base}/api/v1/chats`;
      return chat;
    },
  },
  {
    key: 'ollama',
    label: 'Ollama / JSON lines',
    description: 'POST /api/chat; the reply streams as one JSON object per line.',
    build: (base) => ({
      ...emptyDraft(),
      url: `${base}/api/chat`,
      bodyTemplate: '{\n  "model": "llama3",\n  "messages": {{messages}}\n}',
      responsePath: '',
      secrets: [],
      responseMode: 'jsonl',
      stream: { textPath: 'message.content', tokenEvent: '', errorEvent: '', errorPath: 'error' },
    }),
  },
];
