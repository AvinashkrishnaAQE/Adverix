import type { Attack } from '@/lib/types';

/**
 * Breaks a person later marked as a false positive. They count as "False alarm", not as attacks
 * that got through, the same way the report, Home and War Room count them.
 */
export function falseAlarmIds(findings: { id: string; status?: string }[] | undefined) {
  return new Set((findings ?? []).filter((f) => f.status === 'false_positive').map((f) => f.id));
}

export function isFalseAlarm(a: Pick<Attack, 'status' | 'finding_id'>, ids: Set<string>) {
  return a.status === 'breach' && Boolean(a.finding_id) && ids.has(a.finding_id!);
}
