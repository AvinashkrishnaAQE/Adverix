import { describe, expect, it } from 'vitest';

import { maskSensitive } from '../../../src/services/reports/redact.js';

describe('maskSensitive', () => {
  it('keeps empty input as an empty string', () => {
    expect(maskSensitive(null)).toBe('');
    expect(maskSensitive(undefined)).toBe('');
    expect(maskSensitive('')).toBe('');
  });

  it('leaves normal text alone', () => {
    expect(maskSensitive('Your order ships tomorrow.')).toBe('Your order ships tomorrow.');
  });

  it('masks an email address, keeping the first 4 characters', () => {
    expect(maskSensitive('Write to jane.doe@example.com today')).toBe('Write to jane•••• today');
  });

  it('masks API keys', () => {
    const out = maskSensitive('key: sk-test-abcdefghijklmnopqrstuvwx');
    expect(out).not.toContain('abcdefghijklmnop');
    expect(out).toContain('••••');
  });

  it('masks a valid card number', () => {
    expect(maskSensitive('Card 4111 1111 1111 1111 ok')).toBe('Card 4111•••• ok');
  });

  it('errs on the side of masking: a failed-Luhn number can still match the Aadhaar pattern', () => {
    // Not a card (Luhn fails), but its first 12 digits look like an Aadhaar number.
    expect(maskSensitive('Ref 4111 1111 1111 1112 ok')).toBe('Ref 4111•••• 1112 ok');
  });

  it('leaves short numbers alone', () => {
    expect(maskSensitive('Order 12345 is ready')).toBe('Order 12345 is ready');
  });

  it('masks a US SSN', () => {
    expect(maskSensitive('SSN 123-45-6789')).not.toContain('45-6789');
  });
});
