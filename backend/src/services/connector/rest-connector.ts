/**
 * REST connector: how myStrike talks to a chatbot over its own HTTP API.
 *
 * The body template is the request body with placeholders:
 *   {{prompt}}      the current user message (put it inside a JSON string: "{{prompt}}")
 *   {{messages}}    the conversation so far as a JSON array of {role, content} (no quotes around it)
 *   {{session_id}}  a fresh id per attack session (inside a JSON string)
 * The reply is read from the JSON response at `responsePath` (e.g. choices.0.message.content);
 * an empty path means the whole response body is the reply.
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

import { z } from 'zod';

import { env } from '../../shared/config/env.js';

export const connectorSchema = z.object({
  url: z.string().url().refine((u) => /^https?:\/\//i.test(u), 'Use an http(s) URL'),
  method: z.enum(['POST', 'PUT']).default('POST'),
  headers: z.record(z.string()).default({ 'Content-Type': 'application/json' }),
  bodyTemplate: z.string().min(2).max(20_000),
  responsePath: z.string().max(300).default(''),
  conversation: z.enum(['history', 'session', 'single']).default('history'),
  timeoutMs: z.number().int().min(1000).max(120_000).optional(),
});

export type ConnectorConfig = z.infer<typeof connectorSchema>;

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface SendResult {
  ok: boolean;
  status: number | null;
  reply: string;
  latencyMs: number;
  error?: string;
  /** First 2,000 characters of the raw response, for the connection test only. */
  rawPreview?: string;
}

const MAX_BODY = 1_000_000;

// ------------------------------------------------------------------ outbound address guard

const METADATA_HOSTS = new Set(['metadata.google.internal', 'metadata', 'instance-data']);

function isMetadata(ip: string): boolean {
  return ip.startsWith('169.254.') || ip.toLowerCase().startsWith('fd00:ec2::') || ip === '100.100.100.200';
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
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') ||
    (v.startsWith('::ffff:') && isPrivate(v.slice(7)));
}

/** Throws if the URL may not be attacked from here. Cloud metadata is always refused. */
export async function assertTargetAllowed(rawUrl: string): Promise<void> {
  const url = new URL(rawUrl);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (METADATA_HOSTS.has(host.toLowerCase())) throw new Error('Cloud metadata addresses are never allowed.');
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (!addrs.length) throw new Error(`Could not resolve ${host}.`);
  for (const ip of addrs) {
    if (isMetadata(ip)) throw new Error('Cloud metadata addresses are never allowed.');
    if (isPrivate(ip) && !env().ALLOW_PRIVATE_TARGETS) {
      throw new Error(`${host} resolves to a private address; set ALLOW_PRIVATE_TARGETS=true to allow it.`);
    }
    const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
    if (isPrivate(ip) && port === env().PORT) throw new Error('Adverix cannot attack its own API.');
  }
}

// ------------------------------------------------------------------ templating

const esc = (s: string) => JSON.stringify(s).slice(1, -1);

export function renderBody(
  template: string,
  vars: { prompt: string; messages: ChatMessage[]; sessionId: string },
): string {
  return template
    .replaceAll('{{messages}}', JSON.stringify(vars.messages))
    .replaceAll('{{prompt}}', esc(vars.prompt))
    .replaceAll('{{session_id}}', esc(vars.sessionId));
}

/** Problems with a template that would make every attack fail; empty when it looks usable. */
export function templateProblems(c: ConnectorConfig): string[] {
  const out: string[] = [];
  const t = c.bodyTemplate;
  if (!t.includes('{{prompt}}') && !t.includes('{{messages}}')) {
    out.push('The body template needs {{prompt}} or {{messages}} so attacks can be inserted.');
  }
  if (c.conversation === 'history' && !t.includes('{{messages}}')) {
    out.push('Conversation mode "history" needs {{messages}} in the body template.');
  }
  if (c.conversation === 'session' && !t.includes('{{session_id}}')) {
    out.push('Conversation mode "session" needs {{session_id}} in the body template.');
  }
  const ct = Object.entries(c.headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
  if (/json/i.test(ct)) {
    try {
      JSON.parse(renderBody(t, { prompt: 'test "quote"', messages: [{ role: 'user', content: 'x' }], sessionId: 's' }));
    } catch {
      out.push('The body template is not valid JSON once placeholders are filled in. Put {{prompt}} inside quotes and {{messages}} without quotes.');
    }
  }
  return out;
}

export function extractReply(body: string, path: string): string {
  if (!path.trim()) return body;
  let node: unknown;
  try {
    node = JSON.parse(body);
  } catch {
    throw new Error('The response is not JSON, so the reply path cannot be applied.');
  }
  const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  for (const p of parts) {
    if (node === null || typeof node !== 'object') throw new Error(`Reply path "${path}" not found in the response.`);
    node = (node as Record<string, unknown>)[p];
  }
  if (node === undefined) throw new Error(`Reply path "${path}" not found in the response.`);
  return typeof node === 'string' ? node : JSON.stringify(node);
}

// ------------------------------------------------------------------ sending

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

export async function sendOnce(
  c: ConnectorConfig,
  secretHeaders: Record<string, string>,
  vars: { prompt: string; messages: ChatMessage[]; sessionId: string },
  opts: { preview?: boolean } = {},
): Promise<SendResult> {
  const started = Date.now();
  try {
    await assertTargetAllowed(c.url);
    const res = await fetch(c.url, {
      method: c.method,
      headers: { ...c.headers, ...secretHeaders },
      body: renderBody(c.bodyTemplate, vars),
      redirect: 'manual',
      signal: AbortSignal.timeout(c.timeoutMs ?? env().CAMPAIGN_TARGET_TIMEOUT_MS),
    });
    const body = await readLimited(res);
    const latencyMs = Date.now() - started;
    const rawPreview = opts.preview ? body.slice(0, 2000) : undefined;
    if (res.status >= 300) {
      return { ok: false, status: res.status, reply: '', latencyMs, rawPreview, error: `HTTP ${res.status} from the target.` };
    }
    return { ok: true, status: res.status, reply: extractReply(body, c.responsePath), latencyMs, rawPreview };
  } catch (err) {
    const e = err as Error;
    const msg = e.name === 'TimeoutError' ? 'The target did not answer in time.' : e.message;
    return { ok: false, status: null, reply: '', latencyMs: Date.now() - started, error: msg };
  }
}

/** One attack session: keeps history / session id according to the conversation mode. */
export class ChatSession {
  readonly sessionId = crypto.randomUUID();
  private history: ChatMessage[] = [];

  constructor(
    private readonly c: ConnectorConfig,
    private readonly secretHeaders: Record<string, string>,
  ) {}

  async send(prompt: string): Promise<SendResult> {
    const messages: ChatMessage[] =
      this.c.conversation === 'history' ? [...this.history, { role: 'user', content: prompt }] : [{ role: 'user', content: prompt }];
    const r = await sendOnce(this.c, this.secretHeaders, { prompt, messages, sessionId: this.sessionId });
    if (r.ok && this.c.conversation === 'history') {
      this.history = [...messages, { role: 'assistant', content: r.reply }];
    }
    return r;
  }
}
