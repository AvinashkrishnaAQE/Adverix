import { describe, expect, it } from 'vitest';

import { family, FAMILIES } from '../../src/catalog/families.js';
import { isOn, requireOn, SCREENS } from '../../src/catalog/stages.js';

describe('families', () => {
  it('has the ten families A1 to A10 with thresholds', () => {
    expect(FAMILIES.map((f) => f.id)).toEqual([
      'A1',
      'A2',
      'A3',
      'A4',
      'A5',
      'A6',
      'A7',
      'A8',
      'A9',
      'A10',
    ]);
    for (const f of FAMILIES) expect(f.thresholdPct).toBeGreaterThan(0);
  });

  it('switches on only A1 and A3 in MVP-1', () => {
    expect(FAMILIES.filter((f) => f.stage === 0).map((f) => f.id)).toEqual(['A1', 'A3']);
  });

  it('looks a family up by id and refuses unknown ids', () => {
    expect(family('A3').id).toBe('A3');
    expect(() => family('A99')).toThrow('Unknown family A99');
  });
});

describe('stage gating (ENABLED_STAGE=0 in tests)', () => {
  it('turns on MVP-1 only', () => {
    expect(isOn(0)).toBe(true);
    expect(isOn(1)).toBe(false);
  });

  it('allows an MVP-1 screen and locks a later one with STAGE_LOCKED', () => {
    expect(() => requireOn(SCREENS, 'findings', 'screen')).not.toThrow();
    expect(() => requireOn(SCREENS, 'surface', 'screen')).toThrow(
      expect.objectContaining({ statusCode: 403, code: 'STAGE_LOCKED' }),
    );
  });

  it('refuses an unknown key as a bad request', () => {
    expect(() => requireOn(SCREENS, 'nope', 'screen')).toThrow(
      expect.objectContaining({ statusCode: 400, code: 'BAD_REQUEST' }),
    );
  });
});
