import { describe, expect, it } from 'vitest';

import { emptyDraft } from '@/components/project/connector-draft';
import {
  draftFromRequest,
  parseCurl,
  parseRawHttp,
  parseRequest,
  type ParsedRequest,
} from '@/lib/request-import';

describe('parseCurl', () => {
  it('reads a Chrome "Copy as cURL (bash)" command', () => {
    const r = parseCurl(
      `curl 'https://bot.example.com/api/chat' \\
  -H 'content-type: application/json' \\
  -H 'authorization: Bearer abc123' \\
  --data-raw '{"message":"hi"}'`,
    );
    expect(r.method).toBe('POST');
    expect(r.url).toBe('https://bot.example.com/api/chat');
    expect(r.headers).toEqual([
      ['content-type', 'application/json'],
      ['authorization', 'Bearer abc123'],
    ]);
    expect(r.body).toBe('{"message":"hi"}');
  });

  it('uses GET without a body and honours -X', () => {
    expect(parseCurl('curl https://x.example.com/a').method).toBe('GET');
    expect(parseCurl("curl -X put https://x.example.com/a -d 'x=1'").method).toBe('PUT');
  });

  it('turns -u into Basic auth and -b into a Cookie header', () => {
    const r = parseCurl("curl -u 'user:pass' -b 'sid=1' https://x.example.com/");
    expect(r.headers).toContainEqual(['Authorization', `Basic ${btoa('user:pass')}`]);
    expect(r.headers).toContainEqual(['Cookie', 'sid=1']);
  });

  it('adds JSON headers for --json', () => {
    const r = parseCurl(`curl --json '{"q":"hi"}' https://x.example.com/`);
    expect(r.headers).toContainEqual(['Content-Type', 'application/json']);
    expect(r.headers).toContainEqual(['Accept', 'application/json']);
  });

  it('moves the data into the URL with -G', () => {
    const r = parseCurl("curl -G -d 'q=hello' https://x.example.com/search");
    expect(r.method).toBe('GET');
    expect(r.url).toBe('https://x.example.com/search?q=hello');
    expect(r.body).toBe('');
  });

  it('assumes http:// and says so', () => {
    const r = parseCurl('curl localhost:4199/chat');
    expect(r.url).toBe('http://localhost:4199/chat');
    expect(r.notes.join(' ')).toContain('http:// was assumed');
  });

  it('gives clear errors', () => {
    expect(() => parseCurl('wget https://x')).toThrow('starts with "curl"');
    expect(() => parseCurl('curl -s')).toThrow('No URL found');
    expect(() => parseCurl('curl -I https://x.example.com')).toThrow('HEAD request');
    expect(() => parseCurl('curl ^"https://x^" ^\n -H x')).toThrow('Copy as cURL (bash)');
    expect(() => parseCurl("curl 'https://x")).toThrow('never closed');
  });

  it('notes a body read from a file', () => {
    expect(parseCurl('curl -d @body.json https://x.example.com/').notes[0]).toContain(
      'from a file',
    );
  });
});

describe('parseRawHttp', () => {
  it('builds the URL from the Host header (https for public hosts)', () => {
    const r = parseRawHttp(
      'POST /api/chat HTTP/1.1\r\nHost: bot.example.com\r\nContent-Type: application/json\r\n\r\n{"message":"hi"}',
    );
    expect(r.url).toBe('https://bot.example.com/api/chat');
    expect(r.body).toBe('{"message":"hi"}');
  });

  it('uses http for local hosts', () => {
    expect(parseRawHttp('POST /chat HTTP/1.1\nHost: localhost:4199\n\n').url).toBe(
      'http://localhost:4199/chat',
    );
  });

  it('needs a request line and a Host header', () => {
    expect(() => parseRawHttp('hello')).toThrow('first line');
    expect(() => parseRawHttp('POST /chat HTTP/1.1\n\n')).toThrow('no Host header');
  });
});

describe('parseRequest', () => {
  it('picks cURL or raw HTTP, and refuses empty or PowerShell input', () => {
    expect(parseRequest('curl https://x.example.com/').url).toBe('https://x.example.com/');
    expect(parseRequest('GET /a HTTP/1.1\nHost: x.example.com').url).toBe(
      'https://x.example.com/a',
    );
    expect(() => parseRequest('  ')).toThrow('Paste a cURL command');
    expect(() => parseRequest('Invoke-WebRequest -Uri x')).toThrow('not as PowerShell');
  });
});

describe('draftFromRequest', () => {
  const req = (o: Partial<ParsedRequest>): ParsedRequest => ({
    method: 'POST',
    url: 'https://bot.example.com/api/chat',
    headers: [],
    body: '',
    notes: [],
    ...o,
  });

  it('puts {{prompt}} where the message was and moves credentials to secrets', () => {
    const { draft, movedSecrets } = draftFromRequest(
      req({
        headers: [
          ['Host', 'bot.example.com'],
          ['Content-Type', 'application/json'],
          ['Authorization', 'Bearer abc'],
          ['X-Trace', '1'],
        ],
        body: '{"message":"hi","model":"m1"}',
      }),
      emptyDraft(),
    );
    expect(draft.bodyTemplate).toContain('"message": "{{prompt}}"');
    expect(draft.bodyTemplate).toContain('"model": "m1"');
    expect(draft.conversation).toBe('single');
    expect(movedSecrets).toEqual(['Authorization']);
    expect(draft.headers.map((h) => h.key)).toEqual(['Content-Type', 'X-Trace']);
    expect(draft.responsePath).toBe('');
  });

  it('turns a chat history into {{messages}}', () => {
    const { draft } = draftFromRequest(
      req({ body: '{"messages":[{"role":"user","content":"hi"}]}' }),
      emptyDraft(),
    );
    expect(draft.conversation).toBe('history');
    expect(draft.bodyTemplate).toContain('"messages": {{messages}}');
  });

  it('warns about a fixed session id', () => {
    const { notes } = draftFromRequest(
      req({ body: '{"message":"hi","session_id":"abc"}' }),
      emptyDraft(),
    );
    expect(notes.join(' ')).toContain('"session_id" has a fixed value');
  });

  it('reads streaming replies from the Accept header', () => {
    const sse = draftFromRequest(
      req({ headers: [['Accept', 'text/event-stream']], body: '{"prompt":"x"}' }),
      emptyDraft(),
    );
    expect(sse.draft.responseMode).toBe('sse');
    const jsonl = draftFromRequest(
      req({ headers: [['Accept', 'application/x-ndjson']], body: '{"prompt":"x"}' }),
      emptyDraft(),
    );
    expect(jsonl.draft.responseMode).toBe('jsonl');
  });

  it('puts {{prompt}} into the query string of a GET', () => {
    const { draft } = draftFromRequest(
      req({ method: 'GET', url: 'https://bot.example.com/ask?lang=en&q=hello' }),
      emptyDraft(),
    );
    expect(draft.url).toBe('https://bot.example.com/ask?lang=en&q={{prompt}}');
    expect(draft.bodyTemplate).toBe('');
  });

  it('uses POST for unsupported methods and says so', () => {
    const { draft, notes } = draftFromRequest(
      req({ method: 'DELETE', body: '{"message":"x"}' }),
      emptyDraft(),
    );
    expect(draft.method).toBe('POST');
    expect(notes.join(' ')).toContain('DELETE is not supported');
  });

  it('makes a plain-text body the prompt', () => {
    const { draft } = draftFromRequest(
      req({ headers: [['Content-Type', 'text/plain']], body: 'hello' }),
      emptyDraft(),
    );
    expect(draft.bodyTemplate).toBe('{{prompt}}');
  });

  it('keeps sign-in steps from the current form', () => {
    const current = emptyDraft();
    current.username = 'tester';
    const { draft } = draftFromRequest(req({ body: '{"message":"x"}' }), current);
    expect(draft.username).toBe('tester');
  });
});
