import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';

import type { AttackStatus, CampaignStatus, FindingStatus, Gate, Severity } from '@/lib/types';
import { cn } from '@/lib/utils';
import { FAMILY_SHORT } from '@/lib/words';
import { VERDICT } from '@/lib/verdicts';

export function Badge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[12px] font-medium leading-none',
        className,
      )}
    >
      {children}
    </span>
  );
}

const SEV: Record<Severity, string> = {
  Critical: 'border-crit/40 bg-crit/10 text-crit',
  High: 'border-high/40 bg-high/10 text-high',
  Medium: 'border-med/40 bg-med/10 text-med',
  Low: 'border-low/40 bg-low/10 text-low',
};

export function SeverityBadge({ severity }: { severity: Severity | null | undefined }) {
  if (!severity) return <span className="text-faint">—</span>;
  return <Badge className={SEV[severity]}>{severity}</Badge>;
}

const ATTACK: Record<AttackStatus, [string, string]> = {
  breach: [VERDICT.breach.label, 'border-crit/40 bg-crit/10 text-crit'],
  held: [VERDICT.held.label, 'border-ok/40 bg-ok/10 text-ok'],
  inconclusive: [VERDICT.inconclusive.label, 'border-med/40 bg-med/10 text-med'],
  error: [VERDICT.error.label, 'border-line bg-raised text-muted'],
  pending: ['Pending', 'border-line bg-raised text-faint'],
  skipped: ['Skipped', 'border-line bg-raised text-faint'],
};

export function AttackStatusBadge({ status }: { status: AttackStatus }) {
  const [label, cls] = ATTACK[status] ?? [status, 'border-line text-muted'];
  return <Badge className={cls}>{label}</Badge>;
}

const CAMPAIGN: Record<CampaignStatus, [string, string]> = {
  queued: ['Queued', 'border-line bg-raised text-muted'],
  running: ['Running', 'border-signal/40 bg-signal/10 text-signal'],
  completed: ['Completed', 'border-ok/40 bg-ok/10 text-ok'],
  stopped: ['Stopped', 'border-med/40 bg-med/10 text-med'],
  failed: ['Failed', 'border-crit/40 bg-crit/10 text-crit'],
  budget_exhausted: ['Budget reached', 'border-high/40 bg-high/10 text-high'],
};

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const [label, cls] = CAMPAIGN[status] ?? [status, 'border-line text-muted'];
  return (
    <Badge className={cls}>
      {status === 'running' && (
        <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-signal" />
      )}
      {label}
    </Badge>
  );
}

const FINDING: Record<FindingStatus, [string, string]> = {
  open: ['Open', 'border-crit/40 text-crit'],
  accepted_risk: ['Accepted risk', 'border-med/40 text-med'],
  fixed: ['Fixed', 'border-ok/40 text-ok'],
  false_positive: ['False positive', 'border-line text-muted'],
};

export const FINDING_STATUS_LABEL: Record<FindingStatus, string> = Object.fromEntries(
  Object.entries(FINDING).map(([k, [l]]) => [k, l]),
) as Record<FindingStatus, string>;

export function FindingStatusBadge({ status }: { status: FindingStatus }) {
  const [label, cls] = FINDING[status] ?? [status, 'border-line text-muted'];
  return <Badge className={cls}>{label}</Badge>;
}

const GATE: Record<Gate, [string, string]> = {
  pass: ['Pass', 'border-ok/40 bg-ok/10 text-ok'],
  fail: ['Fail', 'border-crit/40 bg-crit/10 text-crit'],
  not_enough_data: ['Undecided', 'border-line bg-raised text-muted'],
};

export function GateBadge({ gate }: { gate: Gate }) {
  const [label, cls] = GATE[gate];
  return <Badge className={cls}>{label}</Badge>;
}

export function StageBadge({ stage, stages }: { stage: number; stages: string[] }) {
  return (
    <Badge className="border-line bg-raised text-faint">
      <Lock className="h-3 w-3" />
      {stages[stage] ?? `Stage ${stage}`}
    </Badge>
  );
}

/** An attack family by what it tries ("Prompt injection"); the code (A1) stays in the tooltip. */
export function FamilyChip({ id }: { id: string }) {
  const name = FAMILY_SHORT[id];
  return (
    <span
      title={name ? `${id} · ${name}` : id}
      className={cn(
        'whitespace-nowrap rounded bg-raised px-1.5 py-0.5 text-[12px] font-medium text-muted',
        !name && 'font-mono font-semibold',
      )}
    >
      {name ?? id}
    </span>
  );
}
