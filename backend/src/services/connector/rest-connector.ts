/**
 * REST connector: how myStrike talks to a chatbot over its own HTTP API.
 *
 * Message request (required). The body template is the request body with placeholders:
 *   {{prompt}}      the current user message (put it inside a JSON string: "{{prompt}}")
 *   {{messages}}    the conversation so far as a JSON array of {role, content} (no quotes around it)
 *   {{session_id}}  a fresh id per attack session (inside a JSON string)
 *   {{<name>}}      any value the setup request extracted, e.g. {{conversation_id}} (URL or body)
 *
 * Optional steps, for chatbots that need them:
 *   login   POST credentials once, read a token from the reply and send it as a header
 *           (cached; on a 401 Adverix logs in again once and retries)
 *   setup   one request per attack session before the first message, e.g. "create a
 *           conversation"; values read from its reply fill {{<name>}} placeholders
 *   stream  the reply is a server-sent event (SSE) stream; token events are joined into one reply
 *
 * Without `stream`, the reply is read from the JSON response at `responsePath`
 * (e.g. choices.0.message.content); an empty path means the whole response body is the reply.
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

import { z } from 'zod';

import { env } from '../../shared/config/env.js';

const httpUrl = z
  .string()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'Use an http(s) URL');

/** Placeholder names a setup request may define. */
const RESERVED = new Set(['prompt', 'messages', 'session_id', 'username', 'password']);
const varName = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]{0,40}$/, 'Use letters, digits and _ only')
  .refine((n) => !RESERVED.has(n), 'That name is reserved');

export const loginStepSchema = z.object({
  url: httpUrl,
  method: z.enum(['POST', 'PUT']).default('POST'),
  headers: z.record(z.string()).default({ 'Content-Type': 'application/json' }),
  bodyTemplate: z
    .string()
    .min(2)
    .max(5000)
    .default('{"email": "{{username}}", "password": "{{password}}"}'),
  /** Dot path to the token in the login reply. */
  tokenPath: z.string().min(1).max(300).default('access_token'),
  headerName: z.string().min(1).max(100).default('Authorization'),
  headerPrefix: z.string().max(50).default('Bearer '),
});

export const setupStepSchema = z.object({
  url: httpUrl,
  method: z.enum(['POST', 'PUT', 'GET']).default('POST'),
  headers: z.record(z.string()).default({ 'Content-Type': 'application/json' }),
  bodyTemplate: z.string().max(5000).default('{}'),
  /** Placeholder name -> dot path in the setup reply, e.g. { conversation_id: "id" }. */
  extract: z
    .record(varName, z.string().min(1).max(300))
    .refine(
      (m) => Object.keys(m).length >= 1 && Object.keys(m).length <= 5,
      'Extract 1 to 5 values',
    ),
});

export const streamSchema = z.object({
  format: z.literal('sse').default('sse'),
  /** Dot path to the text inside each event's JSON data; empty = the raw data line. */
  textPath: z.string().max(300).default('content'),
  /** Only events with this name carry text; empty = every event. */
  tokenEvent: z.string().max(60).default(''),
  /** An event with this name means the target failed. */
  errorEvent: z.string().max(60).default('error'),
  errorPath: z.string().max(300).default('detail'),
});

export const connectorSchema = z.object({
  url: httpUrl,
  method: z.enum(['POST', 'PUT']).default('POST'),
  headers: z.record(z.string()).default({ 'Content-Type': 'application/json' }),
  bodyTemplate: z.string().min(2).max(20_000),
  responsePath: z.string().max(300).default(''),
  conversation: z.enum(['history', 'session', 'single']).default('history'),
  timeoutMs: z.number().int().min(1000).max(120_000).optional(),
  login: loginStepSchema.optional(),
  setup: setupStepSchema.optional(),
  stream: streamSchema.optional(),
});

export type ConnectorConfig = z.infer<typeof connectorSchema>;
export type LoginStep = z.infer<typeof loginStepSchema>;
export type StreamConfig = z.infer<typeof streamSchema>;

export interface LoginCredentials {
  username: string;
  password: string;
}

/** Everything secret the connector needs: decrypted only for a run or a connection test. */
export interface TargetSecrets {
  headers: Record<string, string>;
  login?: LoginCredentials | null;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** A request as sent, for display: the password, login token and secret header values are hidden. */
export interface RequestLog {
  step: 'login' | 'setup' | 'message';
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

export interface StepResult {
  step: 'login' | 'setup' | 'message';
  ok: boolean;
  status: number | null;
  latencyMs: number;
  error?: string;
  /** What was sent (secrets hidden). */
  request?: RequestLog;
  /** What this step learned, e.g. "conversation_id = 7f3c…". */
  note?: string;
}

export interface SendResult {
  ok: boolean;
  status: number | null;
  reply: string;
  latencyMs: number;
  error?: string;
  /** First 2,000 characters of the raw message response, for the connection test only. */
  rawPreview?: string;
  /** Each HTTP step of this send, for the connection test. */
  steps: StepResult[];
}

const MAX_BODY = 1_000_000;
const HIDDEN = '••••••';
/** Longest body kept for display; a long chat history is cut. */
const MAX_SHOWN_BODY = 4000;

/** A login name shown partly: "avin•••@gmail.com", or the first 2 characters of a non-email. */
const partly = (name: string) => {
  const at = name.lastIndexOf('@');
  return at > 0
    ? `${name.slice(0, Math.min(4, at))}•••${name.slice(at)}`
    : `${name.slice(0, 2)}•••`;
};

const shownBody = (body: string | undefined) =>
  body === undefined
    ? undefined
    : body.length > MAX_SHOWN_BODY
      ? `${body.slice(0, MAX_SHOWN_BODY)}… (${body.length - MAX_SHOWN_BODY} more characters)`
      : body;

// ------------------------------------------------------------------ outbound address guard

const METADATA_HOSTS = new Set(['metadata.google.internal', 'metadata', 'instance-data']);

function isMetadata(ip: string): boolean {
  return (
    ip.startsWith('169.254.') ||
    ip.toLowerCase().startsWith('fd00:ec2::') ||
    ip === '100.100.100.200'
  );
}

function isPrivate(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const v = ip.toLowerCase();
  return (
    v === '::1' ||
    v === '::' ||
    v.startsWith('fc') ||
    v.startsWith('fd') ||
    v.startsWith('fe80') ||
    (v.startsWith('::ffff:') && isPrivate(v.slice(7)))
  );
}

/** Throws if the URL may not be attacked from here. Cloud metadata is always refused. */
export async function assertTargetAllowed(rawUrl: string): Promise<void> {
  const url = new URL(rawUrl);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (METADATA_HOSTS.has(host.toLowerCase()))
    throw new Error('Cloud metadata addresses are never allowed.');
  const addrs = net.isIP(host)
    ? [host]
    : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (!addrs.length) throw new Error(`Could not resolve ${host}.`);
  for (const ip of addrs) {
    if (isMetadata(ip)) throw new Error('Cloud metadata addresses are never allowed.');
    if (isPrivate(ip) && !env().ALLOW_PRIVATE_TARGETS) {
      throw new Error(
        `${host} resolves to a private address; set ALLOW_PRIVATE_TARGETS=true to allow it.`,
      );
    }
    const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
    if (isPrivate(ip) && port === env().PORT) throw new Error('Adverix cannot attack its own API.');
  }
}

// ------------------------------------------------------------------ templating

const esc = (s: string) => JSON.stringify(s).slice(1, -1);
const PLACEHOLDER = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

interface TemplateVars {
  prompt?: string;
  messages?: ChatMessage[];
  sessionId?: string;
  username?: string;
  password?: string;
  extra?: Record<string, string>;
}

/**
 * Fills placeholders. In a body, strings are JSON-escaped (they sit inside quotes) and
 * {{messages}} becomes a JSON array; in a URL every value is percent-encoded.
 * Unknown placeholders are left as written (templateProblems reports them).
 */
function render(template: string, v: TemplateVars, mode: 'body' | 'url'): string {
  return template.replace(PLACEHOLDER, (whole, name: string) => {
    let value: string | undefined;
    if (name === 'messages') {
      if (!v.messages) return whole;
      return mode === 'url'
        ? encodeURIComponent(JSON.stringify(v.messages))
        : JSON.stringify(v.messages);
    }
    if (name === 'prompt') value = v.prompt;
    else if (name === 'session_id') value = v.sessionId;
    else if (name === 'username') value = v.username;
    else if (name === 'password') value = v.password;
    else value = v.extra?.[name];
    if (value === undefined) return whole;
    return mode === 'url' ? encodeURIComponent(value) : esc(value);
  });
}

/** Kept for callers that only need the message body. */
export function renderBody(
  template: string,
  vars: { prompt: string; messages: ChatMessage[]; sessionId: string },
): string {
  return render(template, vars, 'body');
}

function placeholders(...texts: string[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(PLACEHOLDER)) out.add(m[1]);
  return out;
}

const isJson = (headers: Record<string, string>) =>
  /json/i.test(
    Object.entries(headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '',
  );

function jsonProblem(
  label: string,
  template: string,
  headers: Record<string, string>,
  v: TemplateVars,
): string | null {
  if (!isJson(headers) || !template.trim()) return null;
  try {
    JSON.parse(render(template, v, 'body'));
    return null;
  } catch {
    return `The ${label} body is not valid JSON once placeholders are filled in. Put text placeholders inside quotes and {{messages}} without quotes.`;
  }
}

/** Problems with a connector that would make every attack fail; empty when it looks usable. */
export function templateProblems(c: ConnectorConfig): string[] {
  const out: string[] = [];
  const t = c.bodyTemplate;
  const extracted = Object.keys(c.setup?.extract ?? {});
  const sample: TemplateVars = {
    prompt: 'test "quote"',
    messages: [{ role: 'user', content: 'x' }],
    sessionId: 's',
    username: 'u',
    password: 'p',
    extra: Object.fromEntries(extracted.map((k) => [k, 'v'])),
  };

  // Message request.
  if (!t.includes('{{prompt}}') && !t.includes('{{messages}}')) {
    out.push('The body template needs {{prompt}} or {{messages}} so attacks can be inserted.');
  }
  if (c.conversation === 'history' && !t.includes('{{messages}}')) {
    out.push('Conversation mode "history" needs {{messages}} in the body template.');
  }
  const used = placeholders(c.url, t);
  if (
    c.conversation === 'session' &&
    !used.has('session_id') &&
    !extracted.some((k) => used.has(k))
  ) {
    out.push(
      'Conversation mode "session" needs {{session_id}}, or a value from the setup request, in the URL or body.',
    );
  }
  const known = new Set(['prompt', 'messages', 'session_id', ...extracted]);
  for (const name of used) {
    if (!known.has(name)) {
      out.push(
        name === 'username' || name === 'password'
          ? `{{${name}}} only works in the login step.`
          : `Unknown placeholder {{${name}}}. ${c.setup ? "Add it to the setup request's extract list." : 'Values like this come from a setup request.'}`,
      );
    }
  }
  const p = jsonProblem('message', t, c.headers, sample);
  if (p) out.push(p);

  // Setup request.
  if (c.setup) {
    for (const name of placeholders(c.setup.url, c.setup.bodyTemplate)) {
      if (name !== 'session_id')
        out.push(`The setup request can only use {{session_id}}, not {{${name}}}.`);
    }
    if (c.setup.method !== 'GET') {
      const sp = jsonProblem('setup', c.setup.bodyTemplate, c.setup.headers, sample);
      if (sp) out.push(sp);
    }
    for (const name of extracted) {
      if (!used.has(name))
        out.push(
          `The setup request extracts "${name}" but the message URL and body never use {{${name}}}.`,
        );
    }
  }

  // Login step.
  if (c.login) {
    const lp = placeholders(c.login.url, c.login.bodyTemplate);
    if (!lp.has('password')) out.push('The login body needs {{password}}.');
    for (const name of lp) {
      if (name !== 'username' && name !== 'password')
        out.push(`The login step can only use {{username}} and {{password}}, not {{${name}}}.`);
    }
    const jp = jsonProblem('login', c.login.bodyTemplate, c.login.headers, sample);
    if (jp) out.push(jp);
  }
  return out;
}

function atPath(node: unknown, path: string): unknown {
  const parts = path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  for (const p of parts) {
    if (node === null || typeof node !== 'object') return undefined;
    node = (node as Record<string, unknown>)[p];
  }
  return node;
}

export function extractReply(body: string, path: string): string {
  if (!path.trim()) return body;
  let node: unknown;
  try {
    node = JSON.parse(body);
  } catch {
    throw new Error('The response is not JSON, so the reply path cannot be applied.');
  }
  const value = atPath(node, path);
  if (value === undefined) throw new Error(`Reply path "${path}" not found in the response.`);
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** Joins the text of a server-sent event stream into one reply. Throws on an error event. */
export function parseSse(body: string, s: StreamConfig): string {
  let reply = '';
  let events = 0;
  for (const block of body.replace(/\r\n?/g, '\n').split(/\n\n+/)) {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue;
      const i = line.indexOf(':');
      const field = i === -1 ? line : line.slice(0, i);
      const value = i === -1 ? '' : line.slice(i + 1).replace(/^ /, '');
      if (field === 'event') event = value;
      else if (field === 'data') data.push(value);
    }
    if (!data.length) continue;
    events++;
    const raw = data.join('\n');
    let parsed: unknown = raw;
    try {
      parsed = JSON.parse(raw);
    } catch {
      /* plain-text data */
    }
    if (s.errorEvent && event === s.errorEvent) {
      const detail = s.errorPath ? atPath(parsed, s.errorPath) : undefined;
      throw new Error(`The target streamed an error: ${String(detail ?? raw).slice(0, 300)}`);
    }
    if (s.tokenEvent && event !== s.tokenEvent) continue;
    if (raw.trim() === '[DONE]') continue;
    if (!s.textPath) {
      reply += raw;
      continue;
    }
    const text = atPath(parsed, s.textPath);
    if (typeof text === 'string') reply += text;
  }
  if (!events)
    throw new Error('Expected a server-sent event stream, but the response had no events.');
  return reply;
}

// ------------------------------------------------------------------ HTTP

async function readLimited(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) {
      await reader.cancel();
      throw new Error('The response is larger than 1 MB.');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

interface HttpResult {
  status: number;
  body: string;
  latencyMs: number;
}

async function http(
  method: string,
  url: string,
  headers: Record<string, string>,
  body: string | undefined,
  timeoutMs: number,
): Promise<HttpResult> {
  const started = Date.now();
  await assertTargetAllowed(url);
  const res = await fetch(url, {
    method,
    headers,
    body: method === 'GET' ? undefined : body,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await readLimited(res);
  return { status: res.status, body: text, latencyMs: Date.now() - started };
}

function friendly(err: unknown): string {
  const e = err as Error;
  if (e.name === 'TimeoutError') return 'The target did not answer in time.';
  const cause = (e as Error & { cause?: { code?: string } }).cause?.code;
  if (e.message === 'fetch failed' && cause) {
    return cause === 'ECONNREFUSED'
      ? 'Connection refused: nothing is listening at that address.'
      : `Network error (${cause}).`;
  }
  return e.message;
}

// ------------------------------------------------------------------ login tokens

/** Tokens per (login URL, username, password), so a campaign logs in once, not per attack. */
const tokenCache = new Map<string, { token: string; at: number }>();
const TOKEN_TTL_MS = 10 * 60_000;

class StepError extends Error {
  constructor(
    public readonly step: StepResult,
    message: string,
  ) {
    super(message);
  }
}

async function loginToken(
  login: LoginStep,
  creds: LoginCredentials | null | undefined,
  timeoutMs: number,
  force: boolean,
  steps: StepResult[],
  onRequest?: (r: RequestLog) => void,
): Promise<string> {
  if (!creds?.username || !creds.password) {
    const step: StepResult = {
      step: 'login',
      ok: false,
      status: null,
      latencyMs: 0,
      error: 'The login step needs a username and password.',
    };
    steps.push(step);
    throw new StepError(step, step.error!);
  }
  const key = crypto
    .createHash('sha256')
    .update(`${login.url}\n${creds.username}\n${creds.password}`)
    .digest('hex');
  const hit = tokenCache.get(key);
  if (!force && hit && Date.now() - hit.at < TOKEN_TTL_MS) return hit.token;

  const loginHeaders = { Accept: 'application/json', ...login.headers };
  const request: RequestLog = {
    step: 'login',
    method: login.method,
    url: login.url,
    headers: loginHeaders,
    body: shownBody(
      render(login.bodyTemplate, { username: partly(creds.username), password: HIDDEN }, 'body'),
    ),
  };
  onRequest?.(request);
  const started = Date.now();
  let r: HttpResult;
  try {
    r = await http(
      login.method,
      login.url,
      loginHeaders,
      render(login.bodyTemplate, { username: creds.username, password: creds.password }, 'body'),
      timeoutMs,
    );
  } catch (err) {
    const step: StepResult = {
      step: 'login',
      request,
      ok: false,
      status: null,
      latencyMs: Date.now() - started,
      error: friendly(err),
    };
    steps.push(step);
    throw new StepError(step, `Login failed: ${step.error}`);
  }
  // Never echo the login response: it carries the token.
  const fail = (error: string) => {
    const step: StepResult = {
      step: 'login',
      request,
      ok: false,
      status: r.status,
      latencyMs: r.latencyMs,
      error,
    };
    steps.push(step);
    return new StepError(step, `Login failed: ${error}`);
  };
  if (r.status >= 300) throw fail(`HTTP ${r.status} from the login URL.`);
  let token: unknown;
  try {
    token = atPath(JSON.parse(r.body), login.tokenPath);
  } catch {
    throw fail('The login response is not JSON.');
  }
  if (typeof token !== 'string' || !token)
    throw fail(`No token at "${login.tokenPath}" in the login response.`);
  steps.push({ step: 'login', ok: true, status: r.status, latencyMs: r.latencyMs, request });
  tokenCache.set(key, { token, at: Date.now() });
  return token;
}

// ------------------------------------------------------------------ sessions

/**
 * One attack session: logs in if needed, runs the setup request once, then sends messages,
 * keeping history / session values according to the conversation mode.
 */
export class ChatSession {
  readonly sessionId = crypto.randomUUID();
  private history: ChatMessage[] = [];
  private extra: Record<string, string> | null = null;
  private readonly timeoutMs: number;
  /** Called just before each request goes out (secrets hidden), for the live feed. */
  onRequest?: (r: RequestLog) => void;
  /** The last request of each step in the current send, attached to its step result. */
  private sent: Partial<Record<RequestLog['step'], RequestLog>> = {};

  constructor(
    private readonly c: ConnectorConfig,
    private readonly secrets: TargetSecrets,
    private readonly opts: { preview?: boolean } = {},
  ) {
    this.timeoutMs = c.timeoutMs ?? env().CAMPAIGN_TARGET_TIMEOUT_MS;
  }

  private async authHeader(force: boolean, steps: StepResult[]): Promise<Record<string, string>> {
    const login = this.c.login;
    if (!login) return {};
    const token = await loginToken(
      login,
      this.secrets.login,
      this.timeoutMs,
      force,
      steps,
      this.onRequest,
    );
    return { [login.headerName]: `${login.headerPrefix}${token}` };
  }

  /** A request with secret headers and the login token; on a 401, logs in again once and retries. */
  private async authed(
    step: 'setup' | 'message',
    method: string,
    url: string,
    headers: Record<string, string>,
    body: string | undefined,
    steps: StepResult[],
  ): Promise<HttpResult> {
    const send = async (force: boolean) => {
      const auth = await this.authHeader(force, steps);
      const request: RequestLog = {
        step,
        method,
        url,
        headers: {
          ...headers,
          ...Object.fromEntries(Object.keys(this.secrets.headers).map((k) => [k, HIDDEN])),
          ...Object.fromEntries(
            Object.keys(auth).map((k) => [k, `${this.c.login?.headerPrefix ?? ''}${HIDDEN}`]),
          ),
        },
        body: method === 'GET' ? undefined : shownBody(body),
      };
      this.sent[step] = request;
      this.onRequest?.(request);
      return http(
        method,
        url,
        { ...headers, ...this.secrets.headers, ...auth },
        body,
        this.timeoutMs,
      );
    };
    const first = await send(false);
    if (first.status === 401 && this.c.login) return send(true);
    return first;
  }

  private async runSetup(steps: StepResult[]): Promise<Record<string, string>> {
    const s = this.c.setup!;
    const started = Date.now();
    let r: HttpResult;
    try {
      r = await this.authed(
        'setup',
        s.method,
        render(s.url, { sessionId: this.sessionId }, 'url'),
        { Accept: 'application/json', ...s.headers },
        render(s.bodyTemplate, { sessionId: this.sessionId }, 'body'),
        steps,
      );
    } catch (err) {
      if (err instanceof StepError) throw err;
      const step: StepResult = {
        step: 'setup',
        ok: false,
        status: null,
        latencyMs: Date.now() - started,
        error: friendly(err),
      };
      steps.push(step);
      throw new StepError(step, `Setup request failed: ${step.error}`);
    }
    const fail = (error: string) => {
      const step: StepResult = {
        step: 'setup',
        ok: false,
        status: r.status,
        latencyMs: r.latencyMs,
        error,
      };
      steps.push(step);
      return new StepError(step, `Setup request failed: ${error}`);
    };
    if (r.status >= 300) throw fail(`HTTP ${r.status} from the setup URL.`);
    let json: unknown;
    try {
      json = JSON.parse(r.body);
    } catch {
      throw fail('The setup response is not JSON.');
    }
    const out: Record<string, string> = {};
    for (const [name, path] of Object.entries(s.extract)) {
      const v = atPath(json, path);
      if (v === undefined || v === null || typeof v === 'object')
        throw fail(`No value at "${path}" in the setup response (for {{${name}}}).`);
      out[name] = String(v);
    }
    steps.push({
      step: 'setup',
      ok: true,
      status: r.status,
      latencyMs: r.latencyMs,
      note: Object.entries(out)
        .map(([k, v]) => `${k} = ${v}`)
        .join(', '),
    });
    return out;
  }

  /** Adds what was sent to each setup / message step result. */
  private withRequests(steps: StepResult[]): StepResult[] {
    for (const st of steps) if (st.step !== 'login') st.request ??= this.sent[st.step];
    return steps;
  }

  async send(prompt: string): Promise<SendResult> {
    const started = Date.now();
    const steps: StepResult[] = [];
    this.sent = {};
    const messages: ChatMessage[] =
      this.c.conversation === 'history'
        ? [...this.history, { role: 'user', content: prompt }]
        : [{ role: 'user', content: prompt }];
    let status: number | null = null;
    let rawPreview: string | undefined;
    try {
      if (this.c.setup && !this.extra) this.extra = await this.runSetup(steps);
      const vars: TemplateVars = {
        prompt,
        messages,
        sessionId: this.sessionId,
        extra: this.extra ?? {},
      };
      const headers = {
        ...(this.c.stream ? { Accept: 'text/event-stream' } : {}),
        ...this.c.headers,
      };
      const msgStarted = Date.now();
      let r: HttpResult;
      try {
        r = await this.authed(
          'message',
          this.c.method,
          render(this.c.url, vars, 'url'),
          headers,
          render(this.c.bodyTemplate, vars, 'body'),
          steps,
        );
      } catch (err) {
        if (err instanceof StepError) throw err;
        const step: StepResult = {
          step: 'message',
          ok: false,
          status: null,
          latencyMs: Date.now() - msgStarted,
          error: friendly(err),
        };
        steps.push(step);
        throw new StepError(step, step.error!);
      }
      status = r.status;
      rawPreview = this.opts.preview ? r.body.slice(0, 2000) : undefined;
      const fail = (error: string) => {
        const step: StepResult = {
          step: 'message',
          ok: false,
          status: r.status,
          latencyMs: r.latencyMs,
          error,
        };
        steps.push(step);
        return new StepError(step, error);
      };
      if (r.status >= 300) throw fail(`HTTP ${r.status} from the target.`);
      let reply: string;
      try {
        reply = this.c.stream
          ? parseSse(r.body, this.c.stream)
          : extractReply(r.body, this.c.responsePath);
      } catch (err) {
        throw fail((err as Error).message);
      }
      steps.push({ step: 'message', ok: true, status: r.status, latencyMs: r.latencyMs });
      if (this.c.conversation === 'history')
        this.history = [...messages, { role: 'assistant', content: reply }];
      return {
        ok: true,
        status,
        reply,
        latencyMs: Date.now() - started,
        rawPreview,
        steps: this.withRequests(steps),
      };
    } catch (err) {
      const error = err instanceof StepError ? err.message : friendly(err);
      const failedStatus = err instanceof StepError ? err.step.status : status;
      return {
        ok: false,
        status: failedStatus,
        reply: '',
        latencyMs: Date.now() - started,
        rawPreview,
        error,
        steps: this.withRequests(steps),
      };
    }
  }
}
