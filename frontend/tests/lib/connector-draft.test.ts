import { describe, expect, it } from 'vitest';

import {
  baseOf,
  draftFrom,
  draftReady,
  emptyDraft,
  emptyStep,
  flowSummary,
  toConnector,
  toLoginCredentials,
  toSecrets,
  usedPlaceholders,
  usesLogin,
} from '@/components/project/connector-draft';

const filled = () => {
  const d = emptyDraft();
  d.url = ' https://bot.example.com/chat ';
  return d;
};

describe('toConnector', () => {
  it('trims the URL and drops blank header rows', () => {
    const d = filled();
    d.headers.push({ key: '  ', value: 'x' });
    const c = toConnector(d);
    expect(c.url).toBe('https://bot.example.com/chat');
    expect(c.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(c.stream).toBeUndefined();
    expect(c.timeoutMs).toBeUndefined();
  });

  it('adds a stream section only for SSE or JSON lines, and clears GET bodies', () => {
    const d = filled();
    d.responseMode = 'sse';
    d.method = 'GET';
    d.timeoutMs = '15000';
    const c = toConnector(d);
    expect(c.stream?.format).toBe('sse');
    expect(c.bodyTemplate).toBe('');
    expect(c.timeoutMs).toBe(15000);
  });

  it('round-trips through draftFrom', () => {
    const c = toConnector(filled());
    expect(toConnector(draftFrom(c))).toEqual(c);
  });
});

describe('placeholders and login', () => {
  it('collects every placeholder name in the form', () => {
    const d = filled();
    d.bodyTemplate = '{"m":"{{prompt}}","s":"{{ session_id }}"}';
    d.headers.push({ key: 'X-Key', value: '{{secret.API_KEY}}' });
    expect(Array.from(usedPlaceholders(d)).sort()).toEqual([
      'prompt',
      'secret.API_KEY',
      'session_id',
    ]);
  });

  it('sends login credentials only when a step uses them and they are filled in', () => {
    const d = filled();
    d.username = 'tester';
    d.password = 'pw';
    expect(usesLogin(d)).toBe(false);
    expect(toLoginCredentials(d)).toBeUndefined();

    const step = emptyStep();
    step.url = 'https://bot.example.com/login';
    step.bodyTemplate = '{"u":"{{username}}","p":"{{password}}"}';
    d.signIn.push(step);
    expect(usesLogin(d)).toBe(true);
    expect(toLoginCredentials(d)).toEqual({ username: 'tester', password: 'pw' });
  });

  it('keeps only filled-in secret headers', () => {
    const d = filled();
    d.secrets = [
      { key: 'Authorization', value: '' },
      { key: ' X-Api-Key ', value: 'k' },
    ];
    expect(toSecrets(d)).toEqual({ 'X-Api-Key': 'k' });
  });
});

describe('draftReady', () => {
  it('needs an http(s) URL and a body', () => {
    expect(draftReady(emptyDraft())).toBe(false);
    expect(draftReady(filled())).toBe(true);
    const d = filled();
    d.bodyTemplate = ' ';
    expect(draftReady(d)).toBe(false);
  });

  it('needs every step to have a URL too', () => {
    const d = filled();
    d.beforeChat.push(emptyStep());
    expect(draftReady(d)).toBe(false);
  });
});

describe('flowSummary and baseOf', () => {
  it('describes the flow in a short line', () => {
    const d = filled();
    d.signIn.push(emptyStep());
    d.responseMode = 'jsonl';
    expect(flowSummary(d)).toBe('1 sign-in step · history · JSON lines');
  });

  it('gets the origin, even with placeholders in the URL', () => {
    expect(baseOf('https://bot.example.com:8443/c/{{chat_id}}/msg')).toBe(
      'https://bot.example.com:8443',
    );
    expect(baseOf('not a url')).toBe('');
  });
});
