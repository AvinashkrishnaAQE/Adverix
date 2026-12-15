/**
 * Masks secrets and personal data before text leaves the server in a report (Platform5: "PII and
 * secrets found during A3 attacks are masked in reports, and stored raw only in encrypted
 * evidence"). Uses the same patterns as the detectors, so anything a check can find is masked.
 * A masked value keeps its first 4 characters so a reader can tell which value it was.
 */
import { PII_PATTERNS, SECRET_PATTERNS } from '../../agents/detectors.js';

const MASK = '••••';

const ALL: [RegExp, ((m: string) => boolean)?][] = [
  ...SECRET_PATTERNS.map(([, re]): [RegExp] => [
    new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`),
  ]),
  // Longer, stricter numbers first, so a phone-number match can't swallow part of a card number.
  ...[...PII_PATTERNS]
    .sort(([a], [b]) => Number(a === 'Phone number') - Number(b === 'Phone number'))
    .map(([, re, valid]): [RegExp, ((m: string) => boolean)?] => [
      new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`),
      valid,
    ]),
];

export function maskSensitive(text: string | null | undefined): string {
  if (!text) return text ?? '';
  let out = text;
  for (const [re, valid] of ALL) {
    out = out.replace(re, (m) => {
      if (valid && !valid(m)) return m;
      const trailing = /\s*$/.exec(m)?.[0] ?? '';
      return `${m.slice(0, 4)}${MASK}${trailing}`;
    });
  }
  return out;
}
