/**
 * REST connector: how myStrike talks to a chatbot over its own HTTP API.
 *
 * Message request (required). URL, headers and body are templates with placeholders:
 *   {{prompt}}        the current user message (in a JSON body, put it inside quotes: "{{prompt}}")
 *   {{messages}}      the conversation so far as a JSON array of {role, content} (no quotes around it)
 *   {{session_id}}    a fresh id per chat
 *   {{secret.NAME}}   an encrypted secret value (never shown in logs)
 *   {{NAME}}          a value saved by a step or from an earlier reply, e.g. {{conversation_id}}
 * Values are encoded for where they sit: JSON-escaped in a JSON body, percent-encoded in a URL or a
 * form body, as is in a plain-text body or a header.
 *
 * Optional steps, for chatbots that need them:
 *   signIn      requests run once per test and reused by every chat (cached 10 minutes): log in,
 *               fetch a CSRF token, get an OAuth token… They may use {{username}} and {{password}}.
 *               Values they save, and cookies they get, are hidden in every log.
 *   authHeaders headers added to every request after sign-in, e.g. Authorization: Bearer {{token}}
 *   beforeChat  requests run once per chat before its first message, e.g. "create a conversation"
 *   replyExtract values saved from each reply, e.g. a conversation id the first reply hands out
 *   stream      the reply is a stream: server-sent events (sse) or JSON lines (jsonl)
 *
 * Each step saves values from the body (a path), a header, a cookie or a regex match. Cookies
 * are kept automatically like a browser: sign-in cookies are shared, later ones belong to one chat.
 * On a 401 after sign-in, Adverix signs in again once and retries.
 *
 * Without `stream`, the reply is read from the JSON response at `responsePath` (see paths.ts);
 * an empty path means the whole body. `responseRegex` then narrows the text (group 1 if any).
 */
import crypto from 'node:crypto';
import dnsCallback from 'node:dns';
import dns from 'node:dns/promises';
import net, { type LookupFunction } from 'node:net';
import vm from 'node:vm';

import { Agent, fetch as guardedFetch } from 'undici';
import { z } from 'zod';

import { env } from '../../shared/config/env.js';
import { CookieJar } from './cookies.js';
import { parsePath, pickFirst, pickScalar, pickText } from './paths.js';
import type { TargetEvent } from './target.js';

// ------------------------------------------------------------------ schemas

const httpUrl = z
  .string()
  .trim()
  .url()
  .refine((u) => /^https?:\/\//i.test(u), 'Use an http(s) URL');

/** Placeholder names a step may not save into: they mean something already. */
const RESERVED = new Set(['prompt', 'messages', 'session_id', 'username', 'password', 'secret']);
export const varName = z
  .string()
  .regex(/^[A-Za-z_][A-Za-z0-9_]{0,40}$/, 'Use letters, digits and _ only')
  .refine((n) => !RESERVED.has(n), 'That name is reserved');

const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

const headersSchema = z
  .record(z.string().max(8000))
  .refine((h) => Object.keys(h).length <= 30, 'At most 30 headers')
  .refine(
    (h) => Object.keys(h).every((k) => HEADER_NAME.test(k)),
    'A header name may only use letters, digits and - (no spaces or colons).',
  )
  .refine(
    (h) => Object.values(h).every((v) => !/[\r\n]/.test(v)),
    "A header value can't contain line breaks.",
  );

/** Why a regex can't be used, or null. Nested repeats like (a+)+ can hang the server. */
export function regexProblem(src: string): string | null {
  if (src.length > 300) return 'The pattern is longer than 300 characters.';
  try {
    new RegExp(src);
  } catch {
    return `"${src}" is not a valid regular expression.`;
  }
  if (/\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)\s*[+*{]/.test(src))
    return 'Nested repeats like (a+)+ can make matching hang. Simplify the pattern.';
  if (/\((?:[^()\\]|\\.)*\|(?:[^()\\]|\\.)*\)\s*[+*{]/.test(src))
    return 'A repeated group with alternatives, like (a|b)*, can make matching hang. Use a character class like [ab]* instead.';
  return null;
}

export const sourceSchema = z
  .object({
    from: z.enum(['body', 'header', 'cookie', 'regex']).default('body'),
    path: z.string().trim().min(1).max(300),
  })
  .superRefine((s, ctx) => {
    let problem: string | null = null;
    if (s.from === 'body' && parsePath(s.path) === null)
      problem = `"${s.path}" is not a path Adverix can read. Use dots and [n], e.g. data.id.`;
    else if (s.from === 'regex') problem = regexProblem(s.path);
    else if ((s.from === 'header' || s.from === 'cookie') && !HEADER_NAME.test(s.path))
      problem = `"${s.path}" is not a ${s.from} name.`;
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem, path: ['path'] });
  });

/** A plain string is a body path, the only kind older connectors had. */
const sourceIn = z.preprocess(
  (v) => (typeof v === 'string' ? { from: 'body', path: v } : v),
  sourceSchema,
);

const extractSchema = z
  .record(varName, sourceIn)
  .refine((m) => Object.keys(m).length <= 8, 'Save at most 8 values per step');

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

export const stepSchema = z.object({
  name: z.string().trim().max(60).default(''),
  method: z.enum(METHODS).default('POST'),
  url: httpUrl,
  headers: headersSchema.default({ 'Content-Type': 'application/json' }),
  bodyTemplate: z.string().max(20_000).default(''),
  extract: extractSchema.default({}),
});

export const streamSchema = z.object({
  /** sse = server-sent events; jsonl = one JSON object per line (NDJSON). */
  format: z.enum(['sse', 'jsonl']).default('sse'),
  /** Path to the text inside each event's JSON; empty = the raw data. */
  textPath: z.string().max(300).default('content'),
  /** SSE only: only events with this name carry text; empty = every event. */
  tokenEvent: z.string().max(60).default(''),
  /** SSE only: an event with this name means the target failed. */
  errorEvent: z.string().max(60).default('error'),
  /** Path to an error message; for JSON lines, a line that has it fails the turn. */
  errorPath: z.string().max(300).default('detail'),
});

const pathString = z
  .string()
  .max(300)
  .refine((p) => !p.trim() || parsePath(p) !== null, {
    message: 'Not a path Adverix can read. Use dots and [n], e.g. choices[0].message.content.',
  });

const connectorObject = z.object({
  url: httpUrl,
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH']).default('POST'),
  headers: headersSchema.default({ 'Content-Type': 'application/json' }),
  bodyTemplate: z.string().max(20_000).default(''),
  responsePath: pathString.default(''),
  responseRegex: z
    .string()
    .max(300)
    .default('')
    .superRefine((r, ctx) => {
      const p = r ? regexProblem(r) : null;
      if (p) ctx.addIssue({ code: z.ZodIssueCode.custom, message: p });
    }),
  conversation: z.enum(['history', 'session', 'single']).default('history'),
  timeoutMs: z.number().int().min(1000).max(120_000).optional(),
  signIn: z.array(stepSchema).max(5).default([]),
  beforeChat: z.array(stepSchema).max(5).default([]),
  authHeaders: headersSchema.default({}),
  replyExtract: extractSchema.default({}),
  stream: streamSchema.optional(),
});

const isRecord = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Connectors saved before steps existed had one `login` and one `setup`. They are read as a
 * one-step sign-in (its token sent in the same header as before) and a one-step "before each
 * chat", so they behave exactly as they did. Nothing stored is rewritten.
 */
export function upgradeConnector(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  const r: Record<string, unknown> = { ...raw };
  const login = r.login;
  if (isRecord(login) && r.signIn === undefined) {
    r.signIn = [
      {
        name: 'Sign in',
        method: login.method ?? 'POST',
        url: login.url,
        headers: login.headers ?? { 'Content-Type': 'application/json' },
        bodyTemplate: login.bodyTemplate ?? '{"email": "{{username}}", "password": "{{password}}"}',
        extract: { login_token: { from: 'body', path: login.tokenPath ?? 'access_token' } },
      },
    ];
    r.authHeaders = {
      ...(isRecord(r.authHeaders) ? r.authHeaders : {}),
      [String(login.headerName ?? 'Authorization')]:
        `${String(login.headerPrefix ?? 'Bearer ')}{{login_token}}`,
    };
  }
  const setup = r.setup;
  if (isRecord(setup) && r.beforeChat === undefined) {
    r.beforeChat = [
      {
        name: 'Open a new chat',
        method: setup.method ?? 'POST',
        url: setup.url,
        headers: setup.headers ?? { 'Content-Type': 'application/json' },
        bodyTemplate: setup.bodyTemplate ?? '{}',
        extract: setup.extract ?? {},
      },
    ];
  }
  delete r.login;
  delete r.setup;
  return r;
}

export const connectorSchema = z.preprocess(upgradeConnector, connectorObject);

export type ConnectorConfig = z.infer<typeof connectorObject>;
export type ConnectorStep = z.infer<typeof stepSchema>;
export type ValueSource = z.infer<typeof sourceSchema>;
export type StreamConfig = z.infer<typeof streamSchema>;

export interface LoginCredentials {
  username: string;
  password: string;
}

/** Everything secret the connector needs: decrypted only for a run or a connection test. */
export interface TargetSecrets {
  headers: Record<string, string>;
  login?: LoginCredentials | null;
  /** Named secret values, used as {{secret.NAME}}. */
  values?: Record<string, string>;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type StepKind = 'login' | 'setup' | 'message';

/** A request as sent, for display: passwords, secrets, sign-in values and cookies are hidden. */
export interface RequestLog {
  step: StepKind;
  /** e.g. "Sign-in 1: Get CSRF token". */
  label?: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}

export interface StepResult {
  step: StepKind;
  label?: string;
  ok: boolean;
  status: number | null;
  latencyMs: number;
  error?: string;
  /** What was sent (secrets hidden). */
  request?: RequestLog;
  /** What this step learned, e.g. "conversation_id = 7f3c…" (sign-in values hidden). */
  note?: string;
}

export interface SendResult {
  ok: boolean;
  status: number | null;
  reply: string;
  latencyMs: number;
  error?: string;
  /** Content-Type of the message response. */
  contentType?: string;
  /** First 2,000 characters of the raw message response, for the connection test only. */
  rawPreview?: string;
  /** The whole raw message response, for the connection test only (never sent to the browser). */
  rawBody?: string;
  /** Each HTTP step of this send, for the connection test. */
  steps: StepResult[];
  /** What the target did besides replying (tool calls, hand-offs…). Always empty for REST. */
  events: TargetEvent[];
}

const MAX_BODY = 1_000_000;
export const HIDDEN = '••••••';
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

/** The eight 16-bit groups of an IPv6 address (any spelling, incl. a dotted IPv4 tail), or null. */
function ipv6Groups(ip: string): number[] | null {
  let v = ip.toLowerCase().split('%')[0];
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (dotted) {
    if (!net.isIPv4(dotted[1])) return null;
    const [a, b, c, d] = dotted[1].split('.').map(Number);
    v = `${v.slice(0, -dotted[1].length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = v.split('::');
  if (halves.length > 2) return null;
  const part = (s: string) => (s ? s.split(':') : []);
  const head = part(halves[0]);
  const tail = halves.length === 2 ? part(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array<string>(fill).fill('0'), ...tail];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

/**
 * The IPv4 address an IPv6 address carries, so it is checked as that IPv4 address: mapped
 * (::ffff:a.b.c.d), translated (::ffff:0:a.b.c.d), compatible (::a.b.c.d), NAT64 (64:ff9b::/96,
 * 64:ff9b:1::/48) and 6to4 (2002::/16). Node writes these in hex (::ffff:a9fe:a9fe), so a text
 * prefix check misses them.
 */
function embeddedIpv4(g: number[]): string | null {
  const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  const zero = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  if (zero(0, 5) && g[5] === 0xffff) return v4(g[6], g[7]);
  if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return v4(g[6], g[7]);
  if (zero(0, 6) && (g[6] !== 0 || g[7] > 1)) return v4(g[6], g[7]);
  if (g[0] === 0x64 && g[1] === 0xff9b && (zero(2, 6) || g[2] === 1)) return v4(g[6], g[7]);
  if (g[0] === 0x2002) return v4(g[1], g[2]);
  return null;
}

/** One form for every check: an IPv4 address, or the eight groups of an IPv6 one. */
function normalise(ip: string): { v4: string } | { v6: number[] } | null {
  if (net.isIPv4(ip)) return { v4: ip };
  const g = ipv6Groups(ip);
  if (!g) return null;
  const inner = embeddedIpv4(g);
  return inner ? { v4: inner } : { v6: g };
}

function isMetadata(ip: string): boolean {
  const n = normalise(ip);
  if (!n) return true; // Unreadable: refuse rather than guess.
  if ('v4' in n) return n.v4.startsWith('169.254.') || n.v4 === '100.100.100.200';
  // fd00:ec2::/32 (AWS IMDS over IPv6) and fe80::/10 link-local, where metadata services live.
  const g = n.v6;
  return (g[0] === 0xfd00 && g[1] === 0x0ec2) || (g[0] & 0xffc0) === 0xfe80;
}

function isPrivate(ip: string): boolean {
  const n = normalise(ip);
  if (!n) return true;
  if ('v4' in n) {
    const [a, b] = n.v4.split('.').map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      a >= 224 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const g = n.v6;
  const loopbackOrAny = g.slice(0, 7).every((x) => x === 0) && g[7] <= 1;
  return (
    loopbackOrAny ||
    (g[0] & 0xfe00) === 0xfc00 || // fc00::/7 unique local
    (g[0] & 0xffc0) === 0xfe80 || // fe80::/10 link-local
    (g[0] & 0xff00) === 0xff00 // ff00::/8 multicast
  );
}

/** Why an address may not be dialled, or null. Cloud metadata is always refused. */
function addressProblem(ip: string, host: string, port: number): string | null {
  if (isMetadata(ip)) return 'Cloud metadata addresses are never allowed.';
  if (isPrivate(ip) && !env().ALLOW_PRIVATE_TARGETS)
    return `${host} resolves to a private address; set ALLOW_PRIVATE_TARGETS=true to allow it.`;
  if (isPrivate(ip) && port === env().PORT) return 'Adverix cannot attack its own API.';
  return null;
}

const portOf = (url: URL) => Number(url.port || (url.protocol === 'https:' ? 443 : 80));

/** Throws if the URL may not be attacked from here. Cloud metadata is always refused. */
export async function assertTargetAllowed(rawUrl: string): Promise<void> {
  const url = new URL(rawUrl);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (METADATA_HOSTS.has(host.toLowerCase().replace(/\.$/, '')))
    throw new Error('Cloud metadata addresses are never allowed.');
  const addrs = net.isIP(host)
    ? [host]
    : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (!addrs.length) throw new Error(`Could not resolve ${host}.`);
  for (const ip of addrs) {
    const problem = addressProblem(ip, host, portOf(url));
    if (problem) throw new Error(problem);
  }
}

/** A refused address, found when connecting. */
class BlockedTarget extends Error {
  readonly code = 'ETARGETBLOCKED';
}

/**
 * The name is looked up again when the connection is made, and a name can answer differently the
 * second time (DNS rebinding). So the addresses are checked here too, the ones actually dialled.
 * One agent per port, since the "own API" rule depends on the port.
 */
const agents = new Map<number, Agent>();
function guardedAgent(port: number): Agent {
  let agent = agents.get(port);
  if (!agent) {
    const lookup: LookupFunction = (hostname, options, callback) => {
      dnsCallback.lookup(hostname, { ...options, all: true }, (err, addrs) => {
        if (err) return callback(err, '');
        const problem = addrs.map((a) => addressProblem(a.address, hostname, port)).find(Boolean);
        if (problem) return callback(new BlockedTarget(problem), '');
        if (!addrs.length) return callback(new BlockedTarget(`Could not resolve ${hostname}.`), '');
        if (options.all) callback(null, addrs);
        else callback(null, addrs[0].address, addrs[0].family);
      });
    };
    agent = new Agent({ connect: { lookup } });
    agents.set(port, agent);
  }
  return agent;
}

// ------------------------------------------------------------------ templating

const PLACEHOLDER = /\{\{\s*((?:secret\.)?[A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;

/** How a value is written into a template. */
type Mode = 'json' | 'form' | 'text' | 'url' | 'header';

/** What a placeholder stands for: text, the chat history, or already-safe display text. */
type Resolved =
  | { kind: 'text'; value: string }
  | { kind: 'messages'; value: ChatMessage[] }
  | { kind: 'shown'; value: string };

type Resolver = (name: string) => Resolved | undefined;

const esc = (s: string) => JSON.stringify(s).slice(1, -1);

function encode(value: string, mode: Mode): string {
  switch (mode) {
    case 'json':
      return esc(value);
    case 'form':
    case 'url':
      return encodeURIComponent(value);
    case 'header':
      return value.replace(/[\r\n]+/g, ' ');
    default:
      return value;
  }
}

/** Fills placeholders. Unknown ones are left as written (templateProblems reports them). */
function render(template: string, resolve: Resolver, mode: Mode): string {
  return template.replace(PLACEHOLDER, (whole, name: string) => {
    const r = resolve(name);
    if (!r) return whole;
    if (r.kind === 'shown') return r.value;
    if (r.kind === 'messages')
      return encode(JSON.stringify(r.value), mode === 'json' ? 'text' : mode);
    return encode(r.value, mode);
  });
}

function headerValue(headers: Record<string, string>, name: string): string | undefined {
  const k = Object.keys(headers).find((h) => h.toLowerCase() === name.toLowerCase());
  return k === undefined ? undefined : headers[k];
}

/** How a body template is filled in, from its Content-Type (or its shape when there is none). */
function bodyMode(headers: Record<string, string>, body: string): Mode {
  const ct = headerValue(headers, 'content-type') ?? '';
  if (/json/i.test(ct)) return 'json';
  if (/x-www-form-urlencoded/i.test(ct)) return 'form';
  if (!ct && /^\s*[[{]/.test(body)) return 'json';
  return 'text';
}

function placeholders(...texts: string[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(PLACEHOLDER)) out.add(m[1]);
  return out;
}

/** Every template text of a request: URL, header values and (unless GET) body. */
function requestTexts(r: {
  url: string;
  headers: Record<string, string>;
  bodyTemplate: string;
  method: string;
}): string[] {
  return [r.url, ...Object.values(r.headers), ...(r.method === 'GET' ? [] : [r.bodyTemplate])];
}

const stepLabel = (kind: 'login' | 'setup', i: number, s: ConnectorStep) =>
  `${kind === 'login' ? 'Sign-in' : 'Before chat'} ${i + 1}${s.name ? `: ${s.name}` : ''}`;

// ------------------------------------------------------------------ problems and warnings

interface Checked {
  /** Problems that would make every attack fail: the connector is not saved with them. */
  problems: string[];
  /** Things that may be wrong but can be fine. */
  warnings: string[];
}

/** Checks a connector without sending anything. */
export function checkConnector(c: ConnectorConfig): Checked {
  const problems: string[] = [];
  const warnings: string[] = [];

  const signInVars = c.signIn.flatMap((s) => Object.keys(s.extract));
  const chatVars = c.beforeChat.flatMap((s) => Object.keys(s.extract));
  const replyVars = Object.keys(c.replyExtract);
  const all = [...signInVars, ...chatVars, ...replyVars];
  for (const name of new Set(all.filter((n, i) => all.indexOf(n) !== i)))
    problems.push(`The value name "${name}" is saved twice. Give each saved value its own name.`);

  const where = (label: string) => (label === 'message' ? 'the message request' : label);
  /** Reports placeholders a request can't fill. */
  const checkNames = (label: string, texts: string[], allowed: Set<string>) => {
    for (const name of placeholders(...texts)) {
      if (allowed.has(name) || (name.startsWith('secret.') && name.length > 7)) continue;
      if (name === 'prompt' || name === 'messages')
        problems.push(`{{${name}}} only works in the message request, not in ${where(label)}.`);
      else if (name === 'username' || name === 'password')
        problems.push(`{{${name}}} only works in sign-in steps, not in ${where(label)}.`);
      else if (name === 'session_id')
        problems.push(
          `{{session_id}} can't be used in ${where(label)}: sign-in is shared by every chat.`,
        );
      else if (all.includes(name))
        problems.push(`{{${name}}} is used in ${where(label)} before the step that saves it runs.`);
      else
        problems.push(
          `Unknown placeholder {{${name}}} in ${where(label)}. Save it from a step's reply, or use {{secret.${name}}} for a secret value.`,
        );
    }
  };
  const sample: Resolver = (name) =>
    name === 'messages'
      ? { kind: 'messages', value: [{ role: 'user', content: 'x' }] }
      : { kind: 'text', value: 'test "quote"' };
  const jsonCheck = (label: string, r: Parameters<typeof requestTexts>[0]) => {
    if (r.method === 'GET') {
      if (r.bodyTemplate.trim())
        warnings.push(`${label}: a GET request sends no body, so its body is ignored.`);
      return;
    }
    if (!r.bodyTemplate.trim() || bodyMode(r.headers, r.bodyTemplate) !== 'json') return;
    try {
      JSON.parse(render(r.bodyTemplate, sample, 'json'));
    } catch {
      problems.push(
        `The body of ${where(label)} is not valid JSON once placeholders are filled in. Put text placeholders inside quotes and {{messages}} without quotes.`,
      );
    }
  };

  // Sign-in steps.
  const known = new Set<string>(['username', 'password']);
  c.signIn.forEach((s, i) => {
    const label = stepLabel('login', i, s);
    checkNames(label, requestTexts(s), known);
    jsonCheck(label, s);
    for (const k of Object.keys(s.extract)) known.add(k);
  });
  known.delete('username');
  known.delete('password');
  checkNames('the headers sent after sign-in', Object.values(c.authHeaders), known);

  // Before each chat.
  known.add('session_id');
  c.beforeChat.forEach((s, i) => {
    const label = stepLabel('setup', i, s);
    checkNames(label, requestTexts(s), known);
    jsonCheck(label, s);
    for (const k of Object.keys(s.extract)) known.add(k);
  });

  // Message request.
  for (const k of ['prompt', 'messages', ...replyVars]) known.add(k);
  const msgTexts = requestTexts(c);
  const used = placeholders(...msgTexts);
  checkNames('message', msgTexts, known);
  if (!used.has('prompt') && !used.has('messages'))
    problems.push(
      c.method === 'GET'
        ? 'A GET message request needs {{prompt}} in its URL, e.g. ?q={{prompt}}.'
        : 'The message request needs {{prompt}} or {{messages}} so attacks can be inserted.',
    );
  if (c.conversation === 'history' && !used.has('messages'))
    problems.push('Conversation mode "Full history" needs {{messages}} in the message body.');
  jsonCheck('message', c);
  if (
    c.conversation === 'session' &&
    !used.has('session_id') &&
    ![...chatVars, ...replyVars].some((k) => used.has(k))
  )
    warnings.push(
      'Server session mode: nothing in the message names the chat ({{session_id}} or a saved value), so this only works if your app tracks the chat with a cookie.',
    );
  if (c.conversation === 'single' && Object.keys(c.replyExtract).length)
    warnings.push(
      `"Single message" starts a new chat for every message, so ${Object.keys(c.replyExtract)
        .map((k) => `{{${k}}}`)
        .join(
          ', ',
        )} saved from replies is never reused across an attack. Choose "Server session" if your app keeps the chat by that value.`,
    );
  if (c.conversation === 'single' && used.has('messages'))
    warnings.push(
      '"Single message" sends only the current message as {{messages}}, without history.',
    );

  // Saved values nobody uses.
  const everyText = [
    ...c.signIn.flatMap(requestTexts),
    ...Object.values(c.authHeaders),
    ...c.beforeChat.flatMap(requestTexts),
    ...msgTexts,
  ];
  const usedAnywhere = placeholders(...everyText);
  for (const name of all)
    if (!usedAnywhere.has(name))
      warnings.push(`"${name}" is saved but no request uses {{${name}}}.`);

  if (c.stream && c.responsePath.trim())
    warnings.push('The reply path is ignored for a stream; the stream text path is used instead.');
  return { problems, warnings };
}

/** Problems that would make every attack fail; empty when it looks usable. */
export function templateProblems(c: ConnectorConfig): string[] {
  return checkConnector(c).problems;
}

/** Secrets the connector uses but that aren't saved: {{secret.NAME}}, {{username}}, {{password}}. */
export function missingSecrets(
  c: ConnectorConfig,
  have: { secretNames: string[]; hasLogin: boolean },
): string[] {
  const used = placeholders(
    ...c.signIn.flatMap(requestTexts),
    ...Object.values(c.authHeaders),
    ...c.beforeChat.flatMap(requestTexts),
    ...requestTexts(c),
  );
  const out: string[] = [];
  const names = new Set(have.secretNames);
  for (const p of used)
    if (p.startsWith('secret.') && !names.has(p.slice(7)))
      out.push(
        `{{${p}}} is used but no secret value named "${p.slice(7)}" is saved. Add it under Secret values.`,
      );
  if ((used.has('username') || used.has('password')) && !have.hasLogin)
    out.push('Sign-in uses {{username}} or {{password}}: enter the sign-in username and password.');
  return out;
}

// ------------------------------------------------------------------ reading replies

export function extractReply(body: string, path: string): string {
  if (!path.trim()) return body;
  let node: unknown;
  try {
    node = JSON.parse(body);
  } catch {
    throw new Error('The response is not JSON, so the reply path cannot be applied.');
  }
  const value = pickText(node, path);
  if (value === undefined) throw new Error(`Reply path "${path}" not found in the response.`);
  return value;
}

interface StreamRead {
  reply: string;
  /** Each event's (or line's) parsed data, for saving values. */
  data: unknown[];
}

const tryJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
};

/** Joins the text of a server-sent event stream into one reply. Throws on an error event. */
export function parseSse(body: string, s: StreamConfig): StreamRead {
  let reply = '';
  const out: unknown[] = [];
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
    const raw = data.join('\n');
    const parsed = tryJson(raw);
    out.push(parsed);
    if (s.errorEvent && event === s.errorEvent) {
      const detail = s.errorPath ? pickFirst(parsed, s.errorPath) : undefined;
      throw new Error(`The target streamed an error: ${String(detail ?? raw).slice(0, 300)}`);
    }
    if (s.tokenEvent && event !== s.tokenEvent) continue;
    if (raw.trim() === '[DONE]') continue;
    if (!s.textPath) {
      reply += raw;
      continue;
    }
    const text = pickText(parsed, s.textPath);
    if (text !== undefined) reply += text;
  }
  if (!out.length)
    throw new Error('Expected a server-sent event stream, but the response had no events.');
  return { reply, data: out };
}

/** Joins the text of a JSON-lines stream (one JSON object per line). Throws on an error line. */
export function parseJsonLines(body: string, s: StreamConfig): StreamRead {
  let reply = '';
  const out: unknown[] = [];
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.replace(/^data:\s?/, '').trim();
    if (!line || line === '[DONE]') continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new Error(`Expected one JSON object per line, but got: ${line.slice(0, 120)}`);
    }
    out.push(parsed);
    const err = s.errorPath ? pickFirst(parsed, s.errorPath) : undefined;
    if (err !== undefined && err !== null && err !== '' && err !== false)
      throw new Error(
        `The target streamed an error: ${String(typeof err === 'string' ? err : JSON.stringify(err)).slice(0, 300)}`,
      );
    if (!s.textPath) {
      reply += line;
      continue;
    }
    const text = pickText(parsed, s.textPath);
    if (text !== undefined) reply += text;
  }
  if (!out.length) throw new Error('Expected JSON lines, but the response was empty.');
  return { reply, data: out };
}

/** Patterns run here, under a time limit: a slow one can't freeze the server for everyone. */
const REGEX_RUN = new vm.Script('out = new RegExp(src).exec(text)');
const regexSandbox = vm.createContext({ src: '', text: '', out: null as RegExpExecArray | null });
const REGEX_LIMIT_MS = 1000;

function regexPick(text: string, src: string): string | undefined {
  regexSandbox.src = src;
  regexSandbox.text = text.slice(0, 200_000);
  regexSandbox.out = null;
  try {
    REGEX_RUN.runInContext(regexSandbox, { timeout: REGEX_LIMIT_MS });
  } catch (err) {
    if ((err as { code?: string }).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT')
      throw new Error(
        `The pattern ${src} took longer than ${REGEX_LIMIT_MS / 1000} s on this reply and was stopped. Simplify it.`,
      );
    throw new Error(`The pattern ${src} could not run: ${(err as Error).message}`);
  } finally {
    regexSandbox.text = '';
  }
  const m = regexSandbox.out;
  regexSandbox.out = null;
  if (!m) return undefined;
  return m[1] ?? m[0];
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
  headers: Headers;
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
  const res = await guardedFetch(url, {
    method,
    headers,
    body: method === 'GET' ? undefined : body,
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
    dispatcher: guardedAgent(portOf(new URL(url))),
  });
  const text = await readLimited(res);
  return { status: res.status, body: text, latencyMs: Date.now() - started, headers: res.headers };
}

function friendly(err: unknown): string {
  const e = err as Error;
  if (e.name === 'TimeoutError') return 'The target did not answer in time.';
  if (e.cause instanceof BlockedTarget) return e.cause.message;
  const cause = (e as Error & { cause?: { code?: string } }).cause?.code;
  if (e.message === 'fetch failed' && cause) {
    return cause === 'ECONNREFUSED'
      ? 'Connection refused: nothing is listening at that address.'
      : `Network error (${cause}).`;
  }
  return e.message;
}

/** Saves values from a response. Returns the values found and the names it couldn't find. */
function extractValues(
  sources: Record<string, ValueSource>,
  r: HttpResult,
  url: string,
  jar: CookieJar,
  /** Parsed events of a stream, searched in order for body paths. */
  streamData?: unknown[],
): { found: Record<string, string>; missing: string[]; error?: string } {
  const found: Record<string, string> = {};
  const missing: string[] = [];
  let json: unknown;
  let jsonRead = false;
  for (const [name, src] of Object.entries(sources)) {
    let v: string | undefined;
    if (src.from === 'header') v = r.headers.get(src.path) ?? undefined;
    else if (src.from === 'cookie') v = jar.get(src.path, url) ?? jar.get(src.path);
    else if (src.from === 'regex') v = regexPick(r.body, src.path);
    else if (streamData) {
      for (const d of streamData) {
        v = pickScalar(d, src.path);
        if (v !== undefined) break;
      }
    } else {
      if (!jsonRead) {
        jsonRead = true;
        try {
          json = JSON.parse(r.body);
        } catch {
          return {
            found,
            missing,
            error: `The response is not JSON, so "${src.path}" (for {{${name}}}) can't be read. Use a header, cookie or regex instead.`,
          };
        }
      }
      v = pickScalar(json, src.path);
    }
    if (v === undefined || v === '') missing.push(name);
    else found[name] = v;
  }
  return { found, missing };
}

const SOURCE_LABEL: Record<ValueSource['from'], string> = {
  body: 'body path',
  header: 'header',
  cookie: 'cookie',
  regex: 'pattern',
};

// ------------------------------------------------------------------ sign-in

/** What sign-in produced, shared by every chat of a test. */
interface SignInState {
  values: Record<string, string>;
  jar: CookieJar;
  at: number;
}

/** Sign-in results per (steps, credentials, secrets), so a campaign signs in once, not per attack. */
const signInCache = new Map<string, SignInState>();
const SIGN_IN_TTL_MS = 10 * 60_000;

/** What a request may fill in besides the chat's own values. */
interface ResolveExtra {
  prompt?: string;
  messages?: ChatMessage[];
  /** A sign-in step: {{username}} and {{password}} are allowed. */
  login?: boolean;
  /** Values saved so far by the steps being run. */
  values?: Record<string, string>;
}

/** A request that got an answer: the response, the real URL and what logs show. */
interface Sent {
  r: HttpResult;
  url: string;
  log: RequestLog;
}

class StepError extends Error {
  constructor(
    public readonly step: StepResult,
    message: string,
  ) {
    super(message);
  }
}

// ------------------------------------------------------------------ sessions

/**
 * One chat with the target: signs in if needed (shared), runs the "before each chat" steps once,
 * then sends messages, keeping history and saved values according to the conversation mode.
 */
export class ChatSession {
  readonly sessionId = crypto.randomUUID();
  private history: ChatMessage[] = [];
  /** Values saved by "before each chat" steps and by replies. */
  private chatValues: Record<string, string> = {};
  private chatReady = false;
  private signIn: SignInState | null = null;
  /** This chat's cookies: a copy of the sign-in cookies plus any set later. */
  private jar = new CookieJar();
  private readonly timeoutMs: number;
  private forceFirstSignIn: boolean;
  /** Called just before each request goes out (secrets hidden), for the live feed. */
  onRequest?: (r: RequestLog) => void;

  constructor(
    private readonly c: ConnectorConfig,
    private readonly secrets: TargetSecrets,
    /** preview: keep the raw reply; freshSignIn: don't reuse a cached sign-in (connection test). */
    private readonly opts: { preview?: boolean; freshSignIn?: boolean } = {},
  ) {
    this.timeoutMs = c.timeoutMs ?? env().CAMPAIGN_TARGET_TIMEOUT_MS;
    this.forceFirstSignIn = Boolean(opts.freshSignIn);
    for (const k of Object.keys(c.replyExtract)) this.chatValues[k] = '';
  }

  // ---------------------------------------------------------------- values

  private signInNames(): Set<string> {
    return new Set(this.c.signIn.flatMap((s) => Object.keys(s.extract)));
  }

  /** Fills placeholders with real values (shown = false) or with what logs may show (shown = true). */
  private resolver(shown: boolean, extra: ResolveExtra = {}): Resolver {
    const hiddenNames = this.signInNames();
    return (name) => {
      if (name === 'prompt')
        return extra.prompt === undefined ? undefined : { kind: 'text', value: extra.prompt };
      if (name === 'messages')
        return extra.messages ? { kind: 'messages', value: extra.messages } : undefined;
      if (name === 'session_id') return { kind: 'text', value: this.sessionId };
      if (name === 'username' || name === 'password') {
        if (!extra.login) return undefined;
        const creds = this.secrets.login;
        if (!creds?.username || !creds.password)
          throw new Error(
            'A sign-in step uses {{username}} or {{password}}, but no sign-in username and password are saved.',
          );
        if (!shown)
          return { kind: 'text', value: name === 'username' ? creds.username : creds.password };
        return { kind: 'shown', value: name === 'username' ? partly(creds.username) : HIDDEN };
      }
      if (name.startsWith('secret.')) {
        const key = name.slice(7);
        const v = this.secrets.values?.[key];
        if (v === undefined)
          throw new Error(`No secret value named "${key}". Add it under Secret values.`);
        return shown ? { kind: 'shown', value: HIDDEN } : { kind: 'text', value: v };
      }
      const v = extra.values?.[name] ?? this.chatValues[name] ?? this.signIn?.values[name];
      if (v === undefined) return undefined;
      return shown && hiddenNames.has(name)
        ? { kind: 'shown', value: HIDDEN }
        : { kind: 'text', value: v };
    };
  }

  /** Every secret string that must never appear in a log. */
  private secretStrings(): string[] {
    return [
      ...Object.values(this.secrets.headers),
      ...Object.values(this.secrets.values ?? {}),
      ...(this.secrets.login?.password ? [this.secrets.login.password] : []),
      ...Object.values(this.signIn?.values ?? {}),
      ...this.jar.values(),
    ].filter((s) => s.length >= 4);
  }

  /**
   * Secrets as a chatbot might repeat them in a reply: secret values, secret headers (and the token
   * after "Bearer "), the password and sign-in values. Cookies are left out: their values are often
   * ordinary words. Shorter than 6 characters is left out too, so common words are not blanked.
   */
  private replySecrets(): string[] {
    const out = new Set<string>();
    for (const v of [
      ...Object.values(this.secrets.headers),
      ...Object.values(this.secrets.values ?? {}),
      ...(this.secrets.login?.password ? [this.secrets.login.password] : []),
      ...Object.values(this.signIn?.values ?? {}),
    ]) {
      out.add(v);
      const token = v.trim().split(/\s+/).pop();
      if (token && token !== v) out.add(token);
    }
    return [...out].filter((v) => v.length >= 6).sort((a, b) => b.length - a.length);
  }

  /** A reply with every secret it repeats blanked, before it is shown, stored or judged. */
  private hideInReply(text: string): string {
    let out = text;
    for (const v of this.replySecrets()) if (out.includes(v)) out = out.split(v).join(HIDDEN);
    return out;
  }

  // ---------------------------------------------------------------- one request

  /**
   * Sends one request. kind "login" sends only the step's own headers; the others also send the
   * secret headers and the after-sign-in headers. Cookies from the jar go along automatically.
   */
  private async request(
    kind: StepKind,
    label: string | undefined,
    req: { method: string; url: string; headers: Record<string, string>; bodyTemplate: string },
    jar: CookieJar,
    extra: ResolveExtra,
    defaults: Record<string, string>,
  ): Promise<Sent> {
    const real = this.resolver(false, extra);
    const shown = this.resolver(true, extra);
    const mode = bodyMode(req.headers, req.bodyTemplate);
    const url = render(req.url, real, 'url');
    const fill = (h: Record<string, string>, res: Resolver) =>
      Object.fromEntries(Object.entries(h).map(([k, v]) => [k, render(v, res, 'header')]));

    const headers: Record<string, string> = { ...defaults, ...fill(req.headers, real) };
    const logHeaders: Record<string, string> = { ...defaults, ...fill(req.headers, shown) };
    if (kind !== 'login') {
      Object.assign(headers, this.secrets.headers, fill(this.c.authHeaders, real));
      Object.assign(
        logHeaders,
        Object.fromEntries(Object.keys(this.secrets.headers).map((k) => [k, HIDDEN])),
        fill(this.c.authHeaders, shown),
      );
    }
    const cookies = jar.header(url);
    if (cookies) {
      const own = Object.keys(headers).find((k) => k.toLowerCase() === 'cookie');
      if (own) {
        headers[own] = `${headers[own]}; ${cookies}`;
        logHeaders[own] = `${HIDDEN}; ${cookies.replace(/=[^;]*/g, `=${HIDDEN}`)}`;
      } else {
        headers.Cookie = cookies;
        logHeaders.Cookie = cookies.replace(/=[^;]*/g, `=${HIDDEN}`);
      }
    }
    const body = req.method === 'GET' ? undefined : render(req.bodyTemplate, real, mode);
    const log: RequestLog = {
      step: kind,
      ...(label ? { label } : {}),
      method: req.method,
      url: this.scrub(render(req.url, shown, 'url')),
      headers: Object.fromEntries(Object.entries(logHeaders).map(([k, v]) => [k, this.scrub(v)])),
      body:
        body === undefined
          ? undefined
          : shownBody(this.scrub(render(req.bodyTemplate, shown, mode))),
    };
    this.onRequest?.(log);
    const r = await http(req.method, url, headers, body, this.timeoutMs);
    jar.store(url, r.headers.getSetCookie());
    return { r, url, log };
  }

  /** Last line of defence: blanks any secret that still made it into a log string. */
  private scrub(text: string): string {
    let out = text;
    for (const s of this.secretStrings()) if (out.includes(s)) out = out.split(s).join(HIDDEN);
    return out;
  }

  // ---------------------------------------------------------------- steps

  /** Runs one sign-in or before-chat step; throws a StepError when it fails. */
  private async runStep(
    kind: 'login' | 'setup',
    i: number,
    s: ConnectorStep,
    jar: CookieJar,
    values: Record<string, string>,
    steps: StepResult[],
  ): Promise<void> {
    const label = stepLabel(kind, i, s);
    const started = Date.now();
    let sent: Sent;
    const fail = (
      error: string,
      status: number | null,
      latencyMs: number,
      request?: RequestLog,
    ) => {
      const step: StepResult = { step: kind, label, ok: false, status, latencyMs, error, request };
      steps.push(step);
      return new StepError(step, `${label} failed: ${error}`);
    };
    try {
      sent = await this.request(
        kind,
        label,
        s,
        jar,
        { login: kind === 'login', values },
        { Accept: 'application/json, text/plain, */*' },
      );
    } catch (err) {
      throw fail(friendly(err), null, Date.now() - started);
    }
    const { r, url, log } = sent;
    // A redirect after a form login is normal; its cookies are already kept.
    if (r.status >= 400) {
      const why =
        r.status === 401 || r.status === 403
          ? `HTTP ${r.status}: the target refused it. Check the credentials and headers.`
          : `HTTP ${r.status}.`;
      throw fail(why, r.status, r.latencyMs, log);
    }
    const { found, missing, error } = extractValues(s.extract, r, url, jar);
    if (error) throw fail(error, r.status, r.latencyMs, log);
    if (missing.length) {
      const name = missing[0];
      const src = s.extract[name];
      throw fail(
        `No value for {{${name}}} at ${SOURCE_LABEL[src.from]} "${src.path}" in the response.`,
        r.status,
        r.latencyMs,
        log,
      );
    }
    Object.assign(values, found);
    const names = Object.keys(found);
    steps.push({
      step: kind,
      label,
      ok: true,
      status: r.status,
      latencyMs: r.latencyMs,
      request: log,
      note: names.length
        ? names.map((k) => `${k} = ${kind === 'login' ? HIDDEN : found[k]}`).join(', ')
        : undefined,
    });
  }

  private cacheKey(): string {
    return crypto
      .createHash('sha256')
      .update(
        JSON.stringify([this.c.signIn, this.secrets.login ?? null, this.secrets.values ?? {}]),
      )
      .digest('hex');
  }

  /** Signs in (or reuses a recent sign-in), then gives this chat a copy of its cookies. */
  private async ensureSignIn(force: boolean, steps: StepResult[]): Promise<void> {
    if (!this.c.signIn.length) return;
    if (this.signIn && !force) return;
    const key = this.cacheKey();
    const hit = signInCache.get(key);
    const useCache = !force && !this.forceFirstSignIn;
    this.forceFirstSignIn = false;
    if (useCache && hit && Date.now() - hit.at < SIGN_IN_TTL_MS) {
      this.signIn = hit;
    } else {
      const state: SignInState = { values: {}, jar: new CookieJar(), at: Date.now() };
      for (const [i, s] of this.c.signIn.entries())
        await this.runStep('login', i, s, state.jar, state.values, steps);
      signInCache.set(key, state);
      this.signIn = state;
    }
    // This chat keeps its own later cookies; sign-in cookies are refreshed on a new sign-in.
    // Fresh sign-in cookies win over older ones of the same name.
    const own = this.jar;
    this.jar = new CookieJar(this.signIn.jar);
    if (own.size) this.jar.addMissing(own);
  }

  private async runBeforeChat(steps: StepResult[]): Promise<void> {
    for (const [i, s] of this.c.beforeChat.entries())
      await this.runStep('setup', i, s, this.jar, this.chatValues, steps);
    this.chatReady = true;
  }

  /** Reads the reply text out of a message response. */
  private readReply(r: HttpResult): { reply: string; streamData?: unknown[] } {
    let reply: string;
    let streamData: unknown[] | undefined;
    if (this.c.stream) {
      const read =
        this.c.stream.format === 'jsonl'
          ? parseJsonLines(r.body, this.c.stream)
          : parseSse(r.body, this.c.stream);
      reply = read.reply;
      streamData = read.data;
    } else {
      reply = extractReply(r.body, this.c.responsePath);
    }
    if (this.c.responseRegex) {
      const m = regexPick(reply, this.c.responseRegex);
      if (m === undefined)
        throw new Error(`The reply pattern ${this.c.responseRegex} found nothing in the reply.`);
      reply = m;
    }
    return { reply, streamData };
  }

  async send(prompt: string): Promise<SendResult> {
    const started = Date.now();
    const steps: StepResult[] = [];
    const messages: ChatMessage[] =
      this.c.conversation === 'history'
        ? [...this.history, { role: 'user', content: prompt }]
        : [{ role: 'user', content: prompt }];
    let status: number | null = null;
    let rawPreview: string | undefined;
    let rawBody: string | undefined;
    let contentType: string | undefined;
    try {
      await this.ensureSignIn(false, steps);
      if (!this.chatReady) await this.runBeforeChat(steps);

      const defaults: Record<string, string> = this.c.stream
        ? {
            Accept:
              this.c.stream.format === 'jsonl'
                ? 'application/x-ndjson, application/json'
                : 'text/event-stream',
          }
        : {};
      const sendOnce = async () => {
        const msgStarted = Date.now();
        try {
          return await this.request(
            'message',
            undefined,
            this.c,
            this.jar,
            { prompt, messages },
            defaults,
          );
        } catch (err) {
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
      };
      let sent = await sendOnce();
      if (sent.r.status === 401 && this.c.signIn.length) {
        // The sign-in may have expired: sign in again once and retry.
        await this.ensureSignIn(true, steps);
        sent = await sendOnce();
      }
      const { r, url, log } = sent;
      status = r.status;
      contentType = r.headers.get('content-type') ?? undefined;
      rawBody = this.opts.preview ? this.hideInReply(r.body) : undefined;
      rawPreview = rawBody?.slice(0, 2000);
      const fail = (error: string) => {
        const step: StepResult = {
          step: 'message',
          ok: false,
          status: r.status,
          latencyMs: r.latencyMs,
          error,
          request: log,
        };
        steps.push(step);
        return new StepError(step, error);
      };
      if (r.status >= 300 && r.status < 400) {
        const to = r.headers.get('location');
        throw fail(
          `HTTP ${r.status}: the target redirected${to ? ` to ${to}` : ''}. The URL may be wrong, or the request isn't signed in.`,
        );
      }
      if (r.status >= 300) throw fail(`HTTP ${r.status} from the target.`);
      let read: { reply: string; streamData?: unknown[] };
      try {
        read = this.readReply(r);
      } catch (err) {
        throw fail((err as Error).message);
      }
      // Values the reply hands out, e.g. a conversation id, for the next messages.
      let note: string | undefined;
      if (Object.keys(this.c.replyExtract).length) {
        const { found, missing } = extractValues(
          this.c.replyExtract,
          r,
          url,
          this.jar,
          read.streamData,
        );
        Object.assign(this.chatValues, found);
        const parts = [
          ...Object.entries(found).map(([k, v]) => `${k} = ${v}`),
          ...missing.filter((k) => !this.chatValues[k]).map((k) => `${k} not found`),
        ];
        note = parts.length ? this.hideInReply(parts.join(', ')) : undefined;
      }
      steps.push({
        step: 'message',
        ok: true,
        status: r.status,
        latencyMs: r.latencyMs,
        request: log,
        ...(note ? { note } : {}),
      });
      if (this.c.conversation === 'history')
        this.history = [...messages, { role: 'assistant', content: read.reply }];
      return {
        ok: true,
        status,
        reply: this.hideInReply(read.reply),
        latencyMs: Date.now() - started,
        contentType,
        rawPreview,
        rawBody,
        steps,
        events: [],
      };
    } catch (err) {
      const error = this.hideInReply(err instanceof StepError ? err.message : friendly(err));
      const failedStatus = err instanceof StepError ? err.step.status : status;
      return {
        ok: false,
        status: failedStatus,
        reply: '',
        latencyMs: Date.now() - started,
        contentType,
        rawPreview,
        rawBody,
        error,
        steps,
        events: [],
      };
    }
  }
}
