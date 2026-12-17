/**
 * Reads an OpenAPI 3.x document (JSON or YAML) and suggests connector settings by plain rules: no LLM.
 * Everything it returns is a suggestion the user confirms before it fills the form.
 */
import { load as loadYaml } from 'js-yaml';

import { emptyDraft, type ConnectorDraft } from '@/components/project/connector-draft';

type Json = Record<string, unknown>;

export interface SpecOperation {
  /** "POST /api/v1/chats" — unique within a spec. */
  id: string;
  method: string;
  path: string;
  summary: string;
  requestSchema: Json | null;
  responseSchema: Json | null;
  responseTypes: string[];
  secured: boolean;
}

export interface ParsedSpec {
  title: string;
  version: string;
  /** Absolute server URL from the spec, or a relative prefix such as "/api", or "". */
  server: string;
  operations: SpecOperation[];
  /** Header auth from securitySchemes when there is no login endpoint, e.g. { name: 'Authorization', prefix: 'Bearer ' }. */
  headerAuth: { name: string; prefix: string } | null;
}

export interface SpecPicks {
  login: string;
  setup: string;
  chat: string;
}

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Parses JSON or YAML text and checks it is OpenAPI 3.x. Throws a readable Error otherwise. */
export function parseSpec(text: string): ParsedSpec {
  let doc: unknown;
  const trimmed = text.trim();
  if (!trimmed) throw new Error('The document is empty.');
  try {
    doc = trimmed.startsWith('{') ? JSON.parse(trimmed) : loadYaml(trimmed);
  } catch (err) {
    throw new Error(`Not valid JSON or YAML: ${(err as Error).message.split('\n')[0]}`);
  }
  if (!isObj(doc)) throw new Error('Not an OpenAPI document.');
  if (typeof doc.swagger === 'string')
    throw new Error('This is a Swagger 2.0 document. Only OpenAPI 3.x is supported for now.');
  if (typeof doc.openapi !== 'string' || !doc.openapi.startsWith('3.'))
    throw new Error('Not an OpenAPI 3.x document (no "openapi: 3.x" field).');
  if (!isObj(doc.paths)) throw new Error('The document has no paths.');

  const root = doc;
  const resolve = (s: unknown, depth = 0): Json | null => resolveSchema(root, s, depth);
  const globalSecured = Array.isArray(doc.security) && doc.security.length > 0;
  const operations: SpecOperation[] = [];

  for (const [path, item] of Object.entries(doc.paths)) {
    if (!isObj(item)) continue;
    for (const method of ['get', 'post', 'put', 'patch', 'delete']) {
      const op = item[method];
      if (!isObj(op)) continue;
      const reqContent = isObj(op.requestBody)
        ? (resolveRef(root, op.requestBody) as Json | null)?.content
        : undefined;
      const requestSchema = isObj(reqContent) ? resolve(firstJson(reqContent)?.schema) : null;
      const ok = pickSuccess(op.responses);
      const resContent = ok && isObj(ok.content) ? ok.content : {};
      operations.push({
        id: `${method.toUpperCase()} ${path}`,
        method: method.toUpperCase(),
        path,
        summary: String(op.summary ?? op.operationId ?? ''),
        requestSchema,
        responseSchema: resolve(firstJson(resContent)?.schema),
        responseTypes: Object.keys(resContent),
        secured: Array.isArray(op.security) ? op.security.length > 0 : globalSecured,
      });
    }
  }
  if (!operations.length) throw new Error('The document has no operations.');

  const servers = Array.isArray(doc.servers) ? doc.servers : [];
  const server =
    isObj(servers[0]) && typeof servers[0].url === 'string'
      ? servers[0].url.replace(/\/+$/, '')
      : '';
  const info = isObj(doc.info) ? doc.info : {};

  return {
    title: String(info.title ?? 'Untitled API'),
    version: String(info.version ?? ''),
    server,
    operations,
    headerAuth: headerAuthOf(doc),
  };
}

/** Best guesses for the login, setup (create conversation) and chat operations. "" means none. */
export function suggestPicks(spec: ParsedSpec): SpecPicks {
  const ops = spec.operations.filter((o) => o.method === 'POST' || o.method === 'PUT');
  const login = best(ops, loginScore);
  const chat = best(
    ops.filter((o) => o.id !== login),
    chatScore,
  );
  const chatOp = spec.operations.find((o) => o.id === chat);
  const setup = chatOp ? suggestSetup(spec, chatOp, login) : '';
  return { login, setup, chat };
}

/** Builds a connector draft from the picks. Notes say what the user should check by hand. */
export function draftFromSpec(
  spec: ParsedSpec,
  picks: SpecPicks,
  baseUrl: string,
): { draft: ConnectorDraft; notes: string[] } {
  const notes: string[] = [];
  const find = (id: string) => spec.operations.find((o) => o.id === id);
  const base = joinBase(baseUrl.trim().replace(/\/+$/, ''), spec.server);
  const draft = emptyDraft();
  draft.secrets = [];

  const chat = find(picks.chat);
  if (!chat) return { draft, notes: ['Pick the chat endpoint first.'] };

  // Login step.
  const login = find(picks.login);
  if (login) {
    const props = propsOf(login.requestSchema);
    const userField =
      Object.keys(props).find((k) => /^(email|username|user_?name|login|user)$/i.test(k)) ??
      'email';
    const passField = Object.keys(props).find((k) => /pass/i.test(k)) ?? 'password';
    const tokenPath =
      findPath(login.responseSchema, /^(access_?token|accesstoken|token|jwt|id_?token)$/i) ??
      'access_token';
    draft.signIn = [
      {
        name: 'Log in',
        method: 'POST',
        url: base + login.path,
        headers: [{ key: 'Content-Type', value: 'application/json' }],
        bodyTemplate: `{\n  "${userField}": "{{username}}",\n  "${passField}": "{{password}}"\n}`,
        extract: [{ name: 'access_token', from: 'body', path: tokenPath }],
      },
    ];
    draft.authHeaders = [{ key: 'Authorization', value: 'Bearer {{access_token}}' }];
    if (!Object.keys(props).length)
      notes.push('The login body is not described in the spec: check the login body fields.');
  } else if (spec.headerAuth) {
    draft.secrets = [{ key: spec.headerAuth.name, value: spec.headerAuth.prefix }];
    notes.push(
      `The API uses a ${spec.headerAuth.name} header: paste the value under Secret headers.`,
    );
  }

  // Chat path parameters come from the setup request's reply.
  const params = Array.from(chat.path.matchAll(/\{([^}]+)\}/g), (m) => m[1]);
  const setup = find(picks.setup);
  if (params.length && setup) {
    const resProps = propsOf(setup.responseSchema);
    draft.beforeChat = [
      {
        name: 'Open a new chat',
        method: setup.method === 'PUT' ? 'PUT' : 'POST',
        url: base + setup.path,
        headers: [{ key: 'Content-Type', value: 'application/json' }],
        bodyTemplate: '{}',
        extract: params.map((p) => ({
          name: p,
          from: 'body' as const,
          path:
            p in resProps
              ? p
              : (findPath(
                  setup.responseSchema,
                  /^(id|uuid|conversation_?id|session_?id|chat_?id)$/i,
                ) ?? 'id'),
        })),
      },
    ];
    if (requiredOf(setup.requestSchema).length)
      notes.push(
        `The setup request requires ${requiredOf(setup.requestSchema).join(', ')}: fill them into the setup body.`,
      );
  } else if (params.length) {
    notes.push(
      `The chat URL needs ${params.map((p) => `{${p}}`).join(', ')}: pick a setup request that creates it, or type a fixed value into the URL.`,
    );
  }
  draft.url =
    base + chat.path.replace(/\{([^}]+)\}/g, (_, p: string) => (setup ? `{{${p}}}` : `{${p}}`));
  draft.method = chat.method === 'PUT' ? 'PUT' : 'POST';

  // Request body.
  const props = propsOf(chat.requestSchema);
  const required = requiredOf(chat.requestSchema);
  const messagesField = Object.keys(props).find(
    (k) => /^messages$/i.test(k) && props[k]?.type === 'array',
  );
  const promptField = Object.keys(props).find(
    (k) => PROMPT_FIELD.test(k) && props[k]?.type === 'string',
  );
  const body: string[] = [];
  if (messagesField) {
    draft.conversation = 'history';
    body.push(`"${messagesField}": {{messages}}`);
  } else if (promptField) {
    draft.conversation = setup ? 'session' : 'single';
    body.push(`"${promptField}": "{{prompt}}"`);
  } else {
    draft.conversation = 'single';
    body.push('"message": "{{prompt}}"');
    notes.push(
      'No message field was found in the chat request schema: check the request body template.',
    );
  }
  for (const field of required) {
    if (field === messagesField || field === promptField) continue;
    const example = exampleOf(props[field]);
    if (example === undefined)
      notes.push(`The chat request requires "${field}": add a value to the body template.`);
    else body.push(`"${field}": ${JSON.stringify(example)}`);
  }
  draft.bodyTemplate = `{\n  ${body.join(',\n  ')}\n}`;

  // Reply.
  if (chat.responseTypes.includes('text/event-stream')) {
    draft.responseMode = 'sse';
    draft.timeoutMs = '60000';
    notes.push(
      'The reply is a stream (SSE). Swagger does not describe stream events: check the text path and event names, then test.',
    );
  } else {
    draft.responsePath = findPath(chat.responseSchema, REPLY_FIELD) ?? '';
    if (!draft.responsePath)
      notes.push('No reply text field was found in the response schema: set the reply path.');
  }
  if (!/^https?:\/\//.test(base))
    notes.push('Set the base URL to where the app runs, e.g. http://localhost:8080.');
  return { draft, notes };
}

// ---------------------------------------------------------------- scoring

const PROMPT_FIELD = /^(content|message|prompt|text|query|input|question|user_?message|msg)$/i;
const REPLY_FIELD = /^(reply|response|answer|content|message|text|output|completion|result)$/i;

function loginScore(o: SpecOperation): number {
  let s = 0;
  if (/(^|\/)(login|signin|sign-in|token|authenticate)(\/|$)/i.test(o.path)) s += 5;
  else if (/auth/i.test(o.path)) s += 1;
  if (/register|signup|sign-up|refresh|logout/i.test(o.path)) s -= 6;
  const props = Object.keys(propsOf(o.requestSchema));
  if (props.some((k) => /pass/i.test(k))) s += 3;
  if (findPath(o.responseSchema, /token/i)) s += 3;
  return s >= 6 ? s : 0;
}

function chatScore(o: SpecOperation): number {
  let s = 0;
  if (/chat|message|conversation|complet|ask|prompt|query|assistant|bot/i.test(o.path)) s += 3;
  if (/messages?\/?$|complet|ask\/?$/i.test(o.path)) s += 2;
  if (/auth|login|register|upload|delete/i.test(o.path)) s -= 5;
  const props = propsOf(o.requestSchema);
  if (Object.entries(props).some(([k, v]) => PROMPT_FIELD.test(k) && v?.type === 'string')) s += 4;
  if (Object.entries(props).some(([k, v]) => /^messages$/i.test(k) && v?.type === 'array')) s += 4;
  if (o.responseTypes.includes('text/event-stream')) s += 2;
  if (findPath(o.responseSchema, REPLY_FIELD)) s += 1;
  return s >= 4 ? s : 0;
}

/** A POST whose path is the chat path's prefix before its first parameter, e.g. /chats for /chats/{id}/messages. */
function suggestSetup(spec: ParsedSpec, chat: SpecOperation, login: string): string {
  const i = chat.path.indexOf('/{');
  if (i === -1) return '';
  const prefix = chat.path.slice(0, i);
  const candidates = spec.operations.filter(
    (o) => o.method === 'POST' && o.id !== chat.id && o.id !== login && !o.path.includes('{'),
  );
  const exact = candidates.find((o) => o.path.replace(/\/+$/, '') === prefix);
  return (
    (
      exact ??
      candidates.find((o) => prefix.startsWith(o.path.replace(/\/+$/, '')) && o.path.length > 1)
    )?.id ?? ''
  );
}

function best(ops: SpecOperation[], score: (o: SpecOperation) => number): string {
  let top = '';
  let topScore = 0;
  for (const o of ops) {
    const s = score(o);
    if (s > topScore) [top, topScore] = [o.id, s];
  }
  return top;
}

// ---------------------------------------------------------------- schema helpers

function resolveRef(root: Json, v: unknown): unknown {
  let cur = v;
  for (let n = 0; n < 10 && isObj(cur) && typeof cur.$ref === 'string'; n++) {
    const ref = cur.$ref;
    if (!ref.startsWith('#/')) return null;
    cur = ref
      .slice(2)
      .split('/')
      .reduce<unknown>(
        (o, k) => (isObj(o) ? o[k.replace(/~1/g, '/').replace(/~0/g, '~')] : undefined),
        root,
      );
  }
  return cur;
}

/** Resolves $ref, merges allOf and takes the first non-null anyOf/oneOf branch, a few levels deep. */
function resolveSchema(root: Json, s: unknown, depth: number): Json | null {
  const r = resolveRef(root, s);
  if (!isObj(r) || depth > 6) return isObj(r) ? r : null;
  if (Array.isArray(r.allOf)) {
    const parts = r.allOf.map((p) => resolveSchema(root, p, depth + 1)).filter(isObj);
    return {
      type: 'object',
      properties: Object.assign({}, ...parts.map((p) => p.properties ?? {})),
      required: parts.flatMap((p) => (Array.isArray(p.required) ? p.required : [])),
    };
  }
  const variants = Array.isArray(r.anyOf) ? r.anyOf : Array.isArray(r.oneOf) ? r.oneOf : null;
  if (variants) {
    const first = variants
      .map((p) => resolveSchema(root, p, depth + 1))
      .find((p) => p && p.type !== 'null');
    return first ?? null;
  }
  const out: Json = { ...r };
  if (isObj(r.properties)) {
    out.properties = Object.fromEntries(
      Object.entries(r.properties).map(([k, v]) => [k, resolveSchema(root, v, depth + 1) ?? {}]),
    );
  }
  if (r.items) out.items = resolveSchema(root, r.items, depth + 1);
  return out;
}

function propsOf(s: Json | null): Record<string, Json> {
  return s && isObj(s.properties) ? (s.properties as Record<string, Json>) : {};
}

function requiredOf(s: Json | null): string[] {
  return s && Array.isArray(s.required)
    ? s.required.filter((x): x is string => typeof x === 'string')
    : [];
}

/** Dot path to the first string property whose name matches, searching objects and first array items. */
function findPath(s: Json | null, name: RegExp, depth = 0): string | null {
  if (!s || depth > 4) return null;
  if (s.type === 'array' && isObj(s.items)) {
    const inner = findPath(s.items, name, depth + 1);
    return inner === null ? null : `0.${inner}`;
  }
  const props = propsOf(s);
  for (const [k, v] of Object.entries(props))
    if (name.test(k) && (v.type === 'string' || !v.type)) return k;
  for (const [k, v] of Object.entries(props)) {
    const inner = findPath(v, name, depth + 1);
    if (inner !== null) return `${k}.${inner}`;
  }
  return null;
}

function exampleOf(s: Json | undefined): unknown {
  if (!s) return undefined;
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (Array.isArray(s.enum) && s.enum.length) return s.enum[0];
  return undefined;
}

function firstJson(content: Json): Json | undefined {
  const key =
    Object.keys(content).find((k) => /json/i.test(k)) ??
    Object.keys(content).find((k) => k !== 'text/event-stream');
  const v = key ? content[key] : undefined;
  return isObj(v) ? v : undefined;
}

function pickSuccess(responses: unknown): Json | null {
  if (!isObj(responses)) return null;
  const key =
    ['200', '201', '2XX', 'default'].find((k) => isObj(responses[k])) ??
    Object.keys(responses).find((k) => k.startsWith('2'));
  const v = key ? responses[key] : null;
  return isObj(v) ? v : null;
}

function headerAuthOf(doc: Json): ParsedSpec['headerAuth'] {
  const schemes =
    isObj(doc.components) && isObj(doc.components.securitySchemes)
      ? Object.values(doc.components.securitySchemes)
      : [];
  for (const s of schemes) {
    if (!isObj(s)) continue;
    if (s.type === 'http' && String(s.scheme).toLowerCase() === 'bearer')
      return { name: 'Authorization', prefix: 'Bearer ' };
    if (s.type === 'http' && String(s.scheme).toLowerCase() === 'basic')
      return { name: 'Authorization', prefix: 'Basic ' };
    if (s.type === 'apiKey' && s.in === 'header' && typeof s.name === 'string')
      return { name: s.name, prefix: '' };
  }
  return null;
}

/** The base URL the user confirmed (prefilled from an absolute server URL); a relative server path ("/api") is appended. */
function joinBase(base: string, server: string): string {
  if (/^https?:\/\//.test(server)) return base;
  return base + (server && server !== '/' ? (server.startsWith('/') ? server : `/${server}`) : '');
}
