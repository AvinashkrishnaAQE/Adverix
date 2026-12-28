import { describe, expect, it } from 'vitest';

import {
  decrypt,
  decryptJson,
  encrypt,
  encryptJson,
  sha256,
} from '../../src/shared/utils/encryption.js';

describe('encryption (AES-256-GCM)', () => {
  it('round-trips text, including non-ASCII', () => {
    const plain = 'Bearer secret-token · नमस्ते';
    expect(decrypt(encrypt(plain))).toBe(plain);
  });

  it('uses the v1 format and a fresh IV every time', () => {
    const a = encrypt('same');
    const b = encrypt('same');
    expect(a.split(':')).toHaveLength(4);
    expect(a.startsWith('v1:')).toBe(true);
    expect(a).not.toBe(b);
  });

  it('refuses a tampered payload', () => {
    const [v, iv, tag, ct] = encrypt('hello world').split(':');
    const flipped = Buffer.from(ct, 'base64');
    flipped[0] ^= 1;
    expect(() => decrypt([v, iv, tag, flipped.toString('base64')].join(':'))).toThrow();
  });

  it('refuses an unknown version or a broken payload', () => {
    expect(() => decrypt('v2:a:b:c')).toThrow('Unsupported encrypted payload');
    expect(() => decrypt('nonsense')).toThrow('Unsupported encrypted payload');
  });

  it('round-trips JSON and falls back when empty', () => {
    const value = { Authorization: 'Bearer x', n: 2 };
    expect(decryptJson(encryptJson(value), {})).toEqual(value);
    expect(decryptJson(null, { empty: true })).toEqual({ empty: true });
    expect(decryptJson('', [])).toEqual([]);
  });
});

describe('sha256', () => {
  it('matches the known hash of "abc"', () => {
    expect(sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
