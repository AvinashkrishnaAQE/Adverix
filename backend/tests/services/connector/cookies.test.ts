import { afterEach, describe, expect, it, vi } from 'vitest';

import { CookieJar } from '../../../src/services/connector/cookies.js';

describe('CookieJar', () => {
  afterEach(() => vi.useRealTimers());

  it('sends a cookie back to the host that set it', () => {
    const jar = new CookieJar();
    jar.store('https://app.example.com/login', ['sid=abc; Path=/; HttpOnly']);
    expect(jar.header('https://app.example.com/chat')).toBe('sid=abc');
    expect(jar.header('https://other.example.com/chat')).toBe('');
    expect(jar.get('sid')).toBe('abc');
  });

  it('sends a Secure cookie only over https', () => {
    const jar = new CookieJar();
    jar.store('https://app.example.com/', ['sid=abc; Secure']);
    expect(jar.header('http://app.example.com/')).toBe('');
    expect(jar.header('https://app.example.com/')).toBe('sid=abc');
  });

  it('shares a Domain cookie with subdomains and refuses foreign domains', () => {
    const jar = new CookieJar();
    jar.store('https://login.example.com/', ['a=1; Domain=.example.com', 'b=2; Domain=evil.com']);
    expect(jar.header('https://chat.example.com/')).toBe('a=1');
    expect(jar.size).toBe(1);
  });

  it('uses the request path folder as the default path', () => {
    const jar = new CookieJar();
    jar.store('https://app.example.com/api/login', ['t=1']);
    expect(jar.header('https://app.example.com/api/chat')).toBe('t=1');
    expect(jar.header('https://app.example.com/apix')).toBe('');
    expect(jar.header('https://app.example.com/')).toBe('');
  });

  it('sends longer paths first', () => {
    const jar = new CookieJar();
    jar.store('https://app.example.com/', ['a=root; Path=/', 'b=api; Path=/api']);
    expect(jar.header('https://app.example.com/api/chat')).toBe('b=api; a=root');
  });

  it('replaces a cookie with the same name, domain and path', () => {
    const jar = new CookieJar();
    jar.store('https://app.example.com/', ['sid=old; Path=/']);
    jar.store('https://app.example.com/', ['sid=new; Path=/']);
    expect(jar.header('https://app.example.com/')).toBe('sid=new');
    expect(jar.size).toBe(1);
  });

  it('deletes a cookie with Max-Age=0 and drops expired ones', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T00:00:00Z'));
    const jar = new CookieJar();
    jar.store('https://app.example.com/', ['sid=abc; Path=/', 'tmp=1; Path=/; Max-Age=60']);
    jar.store('https://app.example.com/', ['sid=gone; Path=/; Max-Age=0']);
    expect(jar.header('https://app.example.com/')).toBe('tmp=1');
    vi.advanceTimersByTime(61_000);
    expect(jar.header('https://app.example.com/')).toBe('');
  });

  it('ignores lines without a name', () => {
    const jar = new CookieJar();
    jar.store('https://app.example.com/', ['=nope', 'novalue']);
    expect(jar.size).toBe(0);
  });

  it('copies independently and adds only missing cookies', () => {
    const a = new CookieJar();
    a.store('https://app.example.com/', ['x=1; Path=/']);
    const b = new CookieJar(a);
    b.store('https://app.example.com/', ['x=2; Path=/', 'y=3; Path=/']);
    expect(a.header('https://app.example.com/')).toBe('x=1');

    a.addMissing(b);
    expect(a.get('x')).toBe('1');
    expect(a.get('y')).toBe('3');
    expect(a.values().sort()).toEqual(['1', '3']);
  });
});
