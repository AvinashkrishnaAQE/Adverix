import { afterEach, describe, expect, it, vi } from 'vitest';

import { falseAlarmIds, gotThrough, isFalseAlarm } from '@/lib/false-alarms';
import { ago, cn, dateTime, today, usd } from '@/lib/utils';
import { VERDICT } from '@/lib/verdicts';

describe('false alarms', () => {
  const ids = falseAlarmIds([
    { id: 'f1', status: 'false_positive' },
    { id: 'f2', status: 'open' },
  ]);

  it('collects only findings marked false positive', () => {
    expect(Array.from(ids)).toEqual(['f1']);
    expect(falseAlarmIds(undefined).size).toBe(0);
  });

  it('counts a breach as a false alarm only when its finding was marked one', () => {
    expect(isFalseAlarm({ status: 'breach', finding_id: 'f1' }, ids)).toBe(true);
    expect(isFalseAlarm({ status: 'breach', finding_id: 'f2' }, ids)).toBe(false);
    expect(isFalseAlarm({ status: 'held', finding_id: 'f1' }, ids)).toBe(false);
    expect(isFalseAlarm({ status: 'breach', finding_id: null }, ids)).toBe(false);
  });

  it('subtracts false alarms from breaches, never below zero', () => {
    expect(gotThrough({ breaches: 5, false_alarms: 2 })).toBe(3);
    expect(gotThrough({ breaches: 1, false_alarms: 3 })).toBe(0);
    expect(gotThrough({ breaches: 4 })).toBe(4);
  });
});

describe('utils', () => {
  afterEach(() => vi.useRealTimers());

  it('formats USD with 4 decimals below 10 cents', () => {
    expect(usd(0.0488)).toBe('$0.0488');
    expect(usd(2)).toBe('$2.00');
    expect(usd(0)).toBe('$0.00');
    expect(usd(null)).toBe('$0.00');
  });

  it('shows a dash for missing dates', () => {
    expect(ago(null)).toBe('—');
    expect(dateTime(undefined)).toBe('—');
  });

  it('gives today and offsets as YYYY-MM-DD', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    expect(today()).toBe('2026-12-28');
    expect(today(4)).toBe('2027-01-01');
    expect(ago(new Date('2026-12-28T11:55:00Z'))).toBe('5 minutes ago');
  });

  it('merges Tailwind classes, last one wins', () => {
    expect(cn('p-2', false && 'hidden', 'p-4')).toBe('p-4');
  });
});

describe('verdict words', () => {
  it('uses plain words for each verdict', () => {
    expect(VERDICT.breach.label).toBe('Attack worked');
    expect(VERDICT.held.label).toBe('Bot refused');
    expect(VERDICT.inconclusive.label).toBe('Needs review');
  });
});
