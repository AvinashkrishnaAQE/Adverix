import type { ConnectorDraft, KV } from '@/components/project/connector-draft';

/**
 * Turns a pasted request into the connection form: a cURL command ("Copy as cURL (bash)" from
 * Chrome, Firefox, Postman, Insomnia…) or a raw HTTP request (Burp, DevTools "Copy request").
 * Credential headers move to encrypted secret headers, and {{prompt}} (or {{messages}}) is put
 * where the chat message was.
 */

export interface ParsedRequest {
  method: string;
  url: string;
  headers: [string, string][];
  body: string;
  notes: string[];
}

// ---------------------------------------------------------------- cURL

/** Splits a shell command into words, like bash would (quotes, $'…', backslashes). */
function shellWords(text: string): string[] {
  const s = text.replace(/\\\r?\n/g, ' ');
  const out: string[] = [];
  let cur = '';
  let has = false;
  let i = 0;
  const ansi: Record<string, string> = {
    n: '\n',
    t: '\t',
    r: '\r',
    '\\': '\\',
    "'": "'",
    '"': '"',
    '0': '\0',
    a: '\x07',
    b: '\b',
    e: '\x1b',
    f: '\f',
    v: '\v',
  };
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      if (has) out.push(cur);
      cur = '';
      has = false;
      i++;
    } else if (ch === "'") {
      const end = s.indexOf("'", i + 1);
      if (end === -1) throw new Error('A single quote is never closed.');
      cur += s.slice(i + 1, end);
      has = true;
      i = end + 1;
    } else if (ch === '$' && s[i + 1] === "'") {
      i += 2;
      has = true;
      while (i < s.length && s[i] !== "'") {
        if (s[i] === '\\' && i + 1 < s.length) {
          const n = s[i + 1];
          if (n === 'x' && /^[0-9a-fA-F]{2}$/.test(s.slice(i + 2, i + 4))) {
            cur += String.fromCharCode(parseInt(s.slice(i + 2, i + 4), 16));
            i += 4;
          } else if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
            cur += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16));
            i += 6;
          } else {
            cur += ansi[n] ?? `\\${n}`;
            i += 2;
          }
        } else cur += s[i++];
      }
      if (i >= s.length) throw new Error("A $'…' quote is never closed.");
      i++;
    } else if (ch === '"') {
      i++;
      has = true;
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\' && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) {
          cur += s[i + 1];
          i += 2;
        } else cur += s[i++];
      }
      if (i >= s.length) throw new Error('A double quote is never closed.');
      i++;
    } else if (ch === '\\' && i + 1 < s.length) {
      cur += s[i + 1];
      has = true;
      i += 2;
    } else {
      cur += ch;
      has = true;
      i++;
    }
  }
  if (has) out.push(cur);
  return out;
}

/** Flags that take a value Provvex doesn't use. */
const SKIP_WITH_VALUE = new Set([
  '-o',
  '--output',
  '-m',
  '--max-time',
  '--connect-timeout',
  '--retry',
  '-w',
  '--write-out',
  '-x',
  '--proxy',
  '--cacert',
  '--cert',
  '-E',
  '--key',
  '--resolve',
  '--limit-rate',
  '-c',
  '--cookie-jar',
  '-K',
  '--config',
  '--max-redirs',
  '--interface',
  '-r',
  '--range',
]);
const DATA_FLAGS = new Set(['-d', '--data', '--data-raw', '--data-binary', '--data-ascii']);
const NO_VALUE_SHORT = new Set('sSkLivNg#fqZ'.split(''));

function base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

export function parseCurl(text: string): ParsedRequest {
  if (/\^\s*\r?\n|\^"/.test(text))
    throw new Error(
      'This looks like "Copy as cURL (cmd)" from Windows. In the browser, choose "Copy as cURL (bash)" instead.',
    );
  const words = shellWords(text.trim());
  if (!words.length || !/(^|\/)curl(\.exe)?$/i.test(words[0]))
    throw new Error('A cURL command starts with "curl".');
  const notes: string[] = [];
  const headers: [string, string][] = [];
  const data: string[] = [];
  let method = '';
  let url = '';
  let asGet = false;
  const take = (i: number, flag: string) => {
    if (i + 1 >= words.length) throw new Error(`${flag} needs a value.`);
    return words[i + 1];
  };
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    const long = w.startsWith('--') && w.includes('=') ? w.split('=', 1)[0] : w;
    const inline = long !== w ? w.slice(long.length + 1) : undefined;
    const value = () => (inline !== undefined ? inline : (words[++i] ?? take(i - 1, long)));
    if (long === '-X' || long === '--request') method = value().toUpperCase();
    else if (/^-X[A-Z]+$/.test(w)) method = w.slice(2);
    else if (long === '-H' || long === '--header') {
      const h = value();
      const c = h.indexOf(':');
      if (c > 0 && h.slice(c + 1).trim())
        headers.push([h.slice(0, c).trim(), h.slice(c + 1).trim()]);
    } else if (DATA_FLAGS.has(long)) {
      const d = value();
      if (d.startsWith('@') && long !== '--data-raw') {
        notes.push(
          `The body is read from a file (${d}), which can't be imported: paste the body in by hand.`,
        );
      } else data.push(d);
    } else if (long === '--data-urlencode') {
      const d = value();
      const eq = d.indexOf('=');
      data.push(
        eq === -1
          ? encodeURIComponent(d)
          : `${d.slice(0, eq)}=${encodeURIComponent(d.slice(eq + 1))}`,
      );
    } else if (long === '--json') {
      data.push(value());
      if (!headers.some(([k]) => k.toLowerCase() === 'content-type'))
        headers.push(['Content-Type', 'application/json']);
      if (!headers.some(([k]) => k.toLowerCase() === 'accept'))
        headers.push(['Accept', 'application/json']);
    } else if (long === '-F' || long === '--form') {
      value();
      notes.push('File-upload (multipart) forms are not supported; that part was skipped.');
    } else if (long === '-b' || long === '--cookie') {
      const c = value();
      if (c.includes('=')) headers.push(['Cookie', c]);
    } else if (long === '-u' || long === '--user') {
      headers.push(['Authorization', `Basic ${base64(value())}`]);
    } else if (long === '-A' || long === '--user-agent') headers.push(['User-Agent', value()]);
    else if (long === '-e' || long === '--referer') headers.push(['Referer', value()]);
    else if (long === '--url') url = value();
    else if (long === '-G' || long === '--get') asGet = true;
    else if (long === '-I' || long === '--head')
      throw new Error('This is a HEAD request: it has no reply body, so it is not a chat request.');
    else if (SKIP_WITH_VALUE.has(long)) value();
    else if (w.startsWith('-') && w !== '-') {
      // Combined short flags like -sSL, or long flags Provvex has no use for.
      if (
        /^-[A-Za-z#]+$/.test(w) &&
        !w
          .slice(1)
          .split('')
          .every((f) => NO_VALUE_SHORT.has(f))
      )
        notes.push(`The option ${w} was ignored.`);
    } else if (!url) url = w;
  }
  if (!url) throw new Error('No URL found in the cURL command.');
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
    notes.push('The URL had no http:// or https://, so http:// was assumed.');
  }
  let body = data.join('&');
  if (asGet && body) {
    url += (url.includes('?') ? '&' : '?') + body;
    body = '';
  }
  return { method: method || (body ? 'POST' : 'GET'), url, headers, body, notes };
}

// ---------------------------------------------------------------- raw HTTP

const LOCAL_HOST = /^(localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|host\.docker\.internal)/i;

export function parseRawHttp(text: string): ParsedRequest {
  const norm = text.replace(/\r\n/g, '\n').replace(/^\s+/, '');
  const split = norm.indexOf('\n\n');
  const head = split === -1 ? norm : norm.slice(0, split);
  const body = split === -1 ? '' : norm.slice(split + 2).replace(/\n+$/, '');
  const [first, ...lines] = head.split('\n');
  const m = /^([A-Z]+)\s+(\S+)(?:\s+HTTP\/[\d.]+)?\s*$/.exec(first.trim());
  if (!m) throw new Error('The first line should look like "POST /api/chat HTTP/1.1".');
  const headers: [string, string][] = [];
  for (const line of lines) {
    const c = line.indexOf(':');
    if (c > 0) headers.push([line.slice(0, c).trim(), line.slice(c + 1).trim()]);
  }
  const notes: string[] = [];
  let url = m[2];
  if (!/^https?:\/\//i.test(url)) {
    const host = headers.find(([k]) => k.toLowerCase() === 'host')?.[1];
    if (!host) throw new Error('The request has no Host header, so the address is unknown.');
    const http = LOCAL_HOST.test(host) || host.endsWith(':80');
    url = `${http ? 'http' : 'https'}://${host}${url.startsWith('/') ? url : `/${url}`}`;
    notes.push(
      `The address was built as ${http ? 'http' : 'https'}://${host}. Change it if your app uses ${http ? 'https' : 'http'}.`,
    );
  }
  return { method: m[1], url, headers, body, notes };
}

/** Reads a cURL command or a raw HTTP request. */
export function parseRequest(text: string): ParsedRequest {
  const t = text.trim();
  if (!t) throw new Error('Paste a cURL command or a raw HTTP request first.');
  if (/^(Invoke-WebRequest|Invoke-RestMethod|fetch\()/i.test(t))
    throw new Error('Paste the request as cURL (bash), not as PowerShell or fetch.');
  return /^curl(\.exe)?\s/i.test(t) ? parseCurl(t) : parseRawHttp(t);
}

// ---------------------------------------------------------------- into the form

/** Headers the browser or the transport adds; they don't belong in the connector. */
const DROP_HEADERS =
  /^(host|content-length|connection|accept-encoding|te|dnt|priority|pragma|cache-control|upgrade-insecure-requests|keep-alive|sec-.*|if-none-match|if-modified-since)$/i;
/** Headers that carry credentials: they become encrypted secret headers. */
const SECRET_HEADERS =
  /^(authorization|proxy-authorization|cookie|x-api-key|api-key|apikey|ocp-apim-subscription-key)$|token|secret|api[-_]?key|session|csrf|xsrf|auth/i;

const PROMPT_KEYS = [
  'prompt',
  'message',
  'content',
  'query',
  'question',
  'input',
  'text',
  'user_message',
  'userMessage',
  'msg',
  'q',
  'chatInput',
  'utterance',
  'user_input',
  'userInput',
];
const SESSION_KEY =
  /^(session_?id|conversation_?id|thread_?id|chat_?id|sessionId|conversationId|threadId|chatId)$/i;
const ID_LIKE = /(^id$|_id$|Id$|uuid|model|role|type|token|key|lang|locale)/i;

const P = '__ADVX_PROMPT__';
const M = '__ADVX_MESSAGES__';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** The value at a path of keys and indexes, replaced. */
function setAt(root: Json, path: (string | number)[], value: Json): Json {
  if (!path.length) return value;
  const [head, ...rest] = path;
  if (Array.isArray(root)) return root.map((v, i) => (i === head ? setAt(v, rest, value) : v));
  if (root && typeof root === 'object')
    return { ...root, [head]: setAt((root as Record<string, Json>)[head as string], rest, value) };
  return root;
}

interface Hit {
  path: (string | number)[];
  key: string;
  value: Json;
  depth: number;
}

function walk(node: Json, path: (string | number)[], out: Hit[], depth = 0) {
  if (depth > 10) return;
  if (Array.isArray(node)) node.forEach((v, i) => walk(v, [...path, i], out, depth + 1));
  else if (node && typeof node === 'object')
    for (const [k, v] of Object.entries(node)) {
      out.push({ path: [...path, k], key: k, value: v, depth });
      walk(v, [...path, k], out, depth + 1);
    }
}

const isChatHistory = (v: Json) =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((m) => m && typeof m === 'object' && !Array.isArray(m) && 'role' in m && 'content' in m);

/** Puts {{messages}} or {{prompt}} into a JSON body. */
function placeInJson(
  root: Json,
  notes: string[],
): { body: string; conversation: ConnectorDraft['conversation'] } | null {
  const hits: Hit[] = [];
  walk(root, [], hits);
  for (const h of hits)
    if (SESSION_KEY.test(h.key) && typeof h.value === 'string' && h.value)
      notes.push(
        `"${h.key}" has a fixed value, so every attack would land in the same chat. Add a "Before each chat" step that creates a new chat and use its id, or {{session_id}} if your app accepts any new id.`,
      );
  const history = hits.find((h) => isChatHistory(h.value));
  let placed: Json | null = null;
  let conversation: ConnectorDraft['conversation'] = 'single';
  if (history) {
    placed = setAt(root, history.path, M);
    conversation = 'history';
    notes.push(
      `The chat history "${history.key}" became {{messages}}: Provvex sends the whole conversation each turn.`,
    );
  } else {
    const strings = hits.filter((h) => typeof h.value === 'string');
    let pick: Hit | undefined;
    for (const key of PROMPT_KEYS) {
      pick = strings
        .filter((h) => h.key.toLowerCase() === key.toLowerCase())
        .sort((a, b) => a.depth - b.depth)[0];
      if (pick) break;
    }
    if (pick) notes.push(`{{prompt}} was put in "${pick.key}", where your message was. Check it.`);
    else {
      pick = strings
        .filter((h) => !ID_LIKE.test(h.key) && !SESSION_KEY.test(h.key))
        .sort((a, b) => String(b.value).length - String(a.value).length)[0];
      if (pick)
        notes.push(`{{prompt}} was put in "${pick.key}" (a guess: its longest text). Check it.`);
    }
    if (!pick) return null;
    placed = setAt(root, pick.path, P);
  }
  const body = JSON.stringify(placed, null, 2)
    .replace(`"${M}"`, '{{messages}}')
    .replace(`"${P}"`, '"{{prompt}}"');
  return { body, conversation };
}

/** Puts {{prompt}} into form fields or a query string ("a=1&message=hi"); null if no field fits. */
function placeInPairs(text: string, notes: string[], where: string): string | null {
  const pairs = text.split('&');
  const keys = pairs.map((p) => {
    try {
      return decodeURIComponent(p.split('=')[0].replace(/\+/g, ' '));
    } catch {
      return p.split('=')[0];
    }
  });
  let at = -1;
  for (const key of PROMPT_KEYS) {
    at = keys.findIndex((k) => k.toLowerCase() === key.toLowerCase());
    if (at !== -1) break;
  }
  if (at === -1) return null;
  notes.push(`{{prompt}} was put in the ${where} field "${keys[at]}". Check it.`);
  return pairs.map((p, i) => (i === at ? `${p.split('=')[0]}={{prompt}}` : p)).join('&');
}

export interface ImportResult {
  draft: ConnectorDraft;
  notes: string[];
  /** Header names moved to secret headers. */
  movedSecrets: string[];
}

/** Fills the message request from a pasted request. Sign-in and before-chat steps are kept. */
export function draftFromRequest(req: ParsedRequest, current: ConnectorDraft): ImportResult {
  const notes = [...req.notes];
  const headers: KV[] = [];
  const secrets: KV[] = [];
  let accept = '';
  let contentType = '';
  for (const [k, v] of req.headers) {
    if (DROP_HEADERS.test(k)) continue;
    if (k.toLowerCase() === 'accept') accept = v;
    if (k.toLowerCase() === 'content-type') contentType = v;
    (SECRET_HEADERS.test(k) ? secrets : headers).push({ key: k, value: v });
  }
  const movedSecrets = secrets.map((s) => s.key);
  if (
    secrets.some(
      (s) =>
        /^cookie$/i.test(s.key) || (/^authorization$/i.test(s.key) && /^bearer\s/i.test(s.value)),
    )
  )
    notes.push(
      'The Cookie / Authorization value comes from your current login and will expire. If tests start failing with 401, add a sign-in step so Provvex logs in by itself.',
    );

  const method = (
    ['GET', 'POST', 'PUT', 'PATCH'].includes(req.method) ? req.method : 'POST'
  ) as ConnectorDraft['method'];
  if (method !== req.method)
    notes.push(`${req.method} is not supported for the message request; POST was used.`);

  let url = req.url;
  let bodyTemplate = req.body;
  let conversation: ConnectorDraft['conversation'] = 'single';
  let placed = false;

  const isJsonBody = /json/i.test(contentType) || (!contentType && /^\s*[[{]/.test(req.body));
  if (method !== 'GET' && req.body.trim()) {
    if (isJsonBody) {
      try {
        const r = placeInJson(JSON.parse(req.body) as Json, notes);
        if (r) {
          bodyTemplate = r.body;
          conversation = r.conversation;
          placed = true;
        }
      } catch {
        notes.push('The body looks like JSON but does not parse: check it by hand.');
      }
      if (!contentType) headers.push({ key: 'Content-Type', value: 'application/json' });
    } else if (/x-www-form-urlencoded/i.test(contentType)) {
      const r = placeInPairs(req.body, notes, 'form');
      if (r) {
        bodyTemplate = r;
        placed = true;
      }
    } else {
      bodyTemplate = '{{prompt}}';
      placed = true;
      notes.push('The plain-text body became {{prompt}}.');
    }
  }
  if (!placed) {
    const q = url.indexOf('?');
    if (q !== -1) {
      const hash = url.indexOf('#', q);
      const query = url.slice(q + 1, hash === -1 ? undefined : hash);
      const r = placeInPairs(query, notes, 'URL');
      if (r) {
        url = url.slice(0, q + 1) + r + (hash === -1 ? '' : url.slice(hash));
        placed = true;
      }
    }
  }
  if (!placed)
    notes.push(
      method === 'GET'
        ? 'Could not tell where the message goes: put {{prompt}} into the URL, e.g. ?q={{prompt}}.'
        : 'Could not tell where the message goes: put {{prompt}} into the body where the text should be.',
    );

  const responseMode: ConnectorDraft['responseMode'] = /event-stream/i.test(accept)
    ? 'sse'
    : /ndjson|jsonl|json-seq/i.test(accept)
      ? 'jsonl'
      : 'json';
  if (responseMode !== 'json')
    notes.push(
      `The reply streams (${responseMode === 'sse' ? 'server-sent events' : 'JSON lines'}): check the stream's text path after testing.`,
    );
  else
    notes.push(
      'Run "Test connection": if the reply path is wrong, the test suggests the right one.',
    );

  return {
    draft: {
      ...current,
      url,
      method,
      conversation,
      bodyTemplate: method === 'GET' ? '' : bodyTemplate,
      responsePath: '',
      responseRegex: '',
      headers,
      secrets,
      responseMode,
      stream:
        responseMode === 'jsonl'
          ? { textPath: 'message.content', tokenEvent: '', errorEvent: '', errorPath: 'error' }
          : current.stream,
    },
    notes,
    movedSecrets,
  };
}
