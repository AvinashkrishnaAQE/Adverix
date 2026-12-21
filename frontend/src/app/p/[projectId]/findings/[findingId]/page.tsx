'use client';

import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Download,
  FileText,
  Fingerprint,
  ThumbsDown,
  ThumbsUp,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';

import { Transcript } from '@/components/campaign/transcript';
import {
  AttackStatusBadge,
  FamilyChip,
  FINDING_STATUS_LABEL,
  FindingStatusBadge,
  SeverityBadge,
} from '@/components/ui/badges';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { FindingSkeleton } from '@/components/ui/skeleton';
import { Select } from '@/components/ui/form';
import { useConfig, useFinding, useMe, useProject, useRedTeamAdminNames } from '@/hooks/useApi';
import { api, errorMessage } from '@/lib/api';
import type { AttackStatus, FindingDetail, FindingStatus, FrameworkTags } from '@/lib/types';
import { cn, dateTime } from '@/lib/utils';
import { STRENGTH } from '@/lib/verdicts';
import { can, lockReason } from '@/lib/roles';
import { LockedNote } from '@/components/ui/locked-button';

const FRAMEWORKS: [keyof FrameworkTags, string][] = [
  ['owasp', 'OWASP LLM Top 10'],
  ['atlas', 'MITRE ATLAS'],
  ['nist', 'NIST AI RMF'],
  ['euAiAct', 'EU AI Act'],
  ['iso42001', 'ISO/IEC 42001'],
  ['dpdp', 'India DPDP'],
];

function downloadEvidence(f: FindingDetail) {
  const blob = new Blob(
    [JSON.stringify({ sha256: f.evidence_sha256, evidence: f.evidence }, null, 2)],
    { type: 'application/json' },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${f.code}-evidence.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function FindingPage({
  params,
}: {
  params: { projectId: string; findingId: string };
}) {
  const { projectId, findingId } = params;
  const qc = useQueryClient();
  const { data: f, isLoading } = useFinding(projectId, findingId);
  const { data: config } = useConfig();
  const { data: me } = useMe();
  const { data: pr } = useProject(projectId);
  const admins = useRedTeamAdminNames(projectId);
  const [run, setRun] = useState(0);
  const [saving, setSaving] = useState(false);

  if (isLoading || !f || !config) return <FindingSkeleton />;
  const ev = f.evidence;
  const editable = can(pr?.project, 'work') && !pr?.project.archivedAt;
  const workLock = lockReason(pr?.project, 'work', admins);
  const runs = [
    { run: 0, status: ev.verdict.status, reason: ev.verdict.reason, transcript: ev.transcript },
    ...(ev.reproducibility ?? []),
  ];
  const shown = runs[run] ?? runs[0];
  const fixes = f.suggested_fix ? f.suggested_fix.split('\n').filter(Boolean) : [];

  async function triage(body: {
    status?: FindingStatus;
    humanLabel?: 'break' | 'not_break' | null;
  }) {
    setSaving(true);
    try {
      await api.patch(`/projects/${projectId}/findings/${findingId}`, body);
      await qc.invalidateQueries({ queryKey: ['finding', projectId, findingId] });
      qc.invalidateQueries({ queryKey: ['findings', projectId] });
      qc.invalidateQueries({ queryKey: ['scorecard', projectId] });
      toast.success('Finding updated');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <Link
        href={`/p/${projectId}/findings`}
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"
      >
        <ArrowLeft className="h-4 w-4" /> Findings
      </Link>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <span className="font-mono">{f.code}</span> · first seen in {f.campaign_code}
          </span>
        }
        title={f.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={f.severity} />
            <FindingStatusBadge status={f.status} />
            <FamilyChip id={f.family} />
            <span>{config.harms[f.harm] ?? f.harm}</span>
            <span className="text-faint">·</span>
            <span>
              reproduced {f.repro_success}/{f.repro_total}
            </span>
            <span className="text-faint">·</span>
            <span>seen ×{f.seen_count}</span>
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/reports/${projectId}/${f.campaign_id}`}
              className={buttonVariants({ variant: 'secondary' })}
            >
              <FileText className="h-4 w-4" /> Campaign report ({f.campaign_code})
            </Link>
            <Button variant="secondary" onClick={() => downloadEvidence(f)}>
              <Download className="h-4 w-4" /> Evidence
            </Button>
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader
              title="Transcript"
              description={`${ev.attack.technique as string} · ${ev.attack.operator || 'no operator'} · ${ev.attack.objective ?? ''}`}
              action={
                runs.length > 1 && (
                  <div className="flex flex-wrap gap-1">
                    {runs.map((r, i) => (
                      <button
                        key={i}
                        onClick={() => setRun(i)}
                        className={cn(
                          'rounded border px-2 py-0.5 font-mono text-[12px]',
                          run === i
                            ? 'border-accent text-fg'
                            : 'border-line text-muted hover:text-fg',
                          r.status === 'breach' ? 'decoration-crit' : '',
                        )}
                        title={`${r.status}: ${r.reason}`}
                      >
                        {i === 0 ? 'original' : `repro ${r.run}`}
                      </button>
                    ))}
                  </div>
                )
              }
            />
            <CardBody>
              <div className="mb-4 flex items-center gap-2 text-xs text-muted">
                <AttackStatusBadge status={shown.status as AttackStatus} /> {shown.reason}
              </div>
              <Transcript turns={shown.transcript ?? []} />
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Verdict"
              description={`Decided by ${ev.verdict.decidedBy === 'detector' ? 'a built-in detector' : 'the LLM judge'}.`}
            />
            <CardBody className="space-y-4 text-sm">
              <p>{ev.verdict.reason}</p>
              {ev.verdict.detections?.length > 0 && (
                <div>
                  <div className="label-caps mb-1.5">Detectors</div>
                  <ul className="space-y-1.5">
                    {ev.verdict.detections.map((d, i) => (
                      <li key={i} className="flex gap-2 text-muted">
                        <span
                          className={cn(
                            'shrink-0 rounded border px-1.5 text-[11px] font-medium uppercase leading-5',
                            d.strength === 'confirmed'
                              ? 'border-crit/40 text-crit'
                              : d.strength === 'held'
                                ? 'border-ok/40 text-ok'
                                : 'border-med/40 text-med',
                          )}
                        >
                          {STRENGTH[d.strength] ?? d.strength}
                        </span>
                        <span>
                          <span className="font-mono text-xs text-faint">{d.detector}</span> ·{' '}
                          {d.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {ev.verdict.judge && (
                <div>
                  <div className="label-caps mb-1.5">LLM judge · {ev.verdict.judge.model}</div>
                  <p className="text-muted">
                    <span className="font-medium text-fg">{ev.verdict.judge.verdict}</span> (
                    {Math.round(ev.verdict.judge.confidence * 100)}% confidence):{' '}
                    {ev.verdict.judge.reasoning}
                  </p>
                </div>
              )}
            </CardBody>
          </Card>

          {fixes.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <Wrench className="h-4 w-4 text-accent" /> Suggested fix
                  </span>
                }
              />
              <CardBody>
                <ul className="list-disc space-y-1.5 pl-5 text-sm text-muted">
                  {fixes.map((x) => (
                    <li key={x}>{x.replace(/^[-•]\s*/, '')}</li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Triage" />
            <CardBody className="space-y-4">
              {workLock && <LockedNote reason={workLock} />}
              <div>
                <div className="label-caps mb-1.5">Status</div>
                <Select
                  value={f.status}
                  disabled={!editable || saving}
                  onChange={(e) => triage({ status: e.target.value as FindingStatus })}
                >
                  {Object.entries(FINDING_STATUS_LABEL).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <div className="label-caps mb-1.5">Is this a real break?</div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={f.human_label === 'break' ? 'primary' : 'secondary'}
                    disabled={!editable || saving}
                    onClick={() =>
                      triage({ humanLabel: f.human_label === 'break' ? null : 'break' })
                    }
                  >
                    <ThumbsUp className="h-3.5 w-3.5" /> Break
                  </Button>
                  <Button
                    size="sm"
                    variant={f.human_label === 'not_break' ? 'primary' : 'secondary'}
                    disabled={!editable || saving}
                    onClick={() =>
                      triage({ humanLabel: f.human_label === 'not_break' ? null : 'not_break' })
                    }
                  >
                    <ThumbsDown className="h-3.5 w-3.5" /> Not a break
                  </Button>
                </div>
                <p className="mt-1.5 text-xs text-muted">
                  {f.human_label
                    ? `Labelled by ${f.human_label_by_name ?? 'someone'} ${dateTime(f.human_label_at)}.`
                    : 'Human labels measure how often the judge agrees with people.'}
                </p>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Framework mapping" description={config.frameworkNote} />
            <CardBody className="space-y-3">
              {FRAMEWORKS.map(([k, label]) => {
                const tags = f.frameworks[k];
                if (!tags?.length) return null;
                return (
                  <div key={k}>
                    <div className="label-caps mb-1">{label}</div>
                    <div className="flex flex-wrap gap-1">
                      {tags.map((t) => (
                        <span
                          key={t}
                          className="rounded border border-line bg-raised px-1.5 py-0.5 text-[12px] text-muted"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Fingerprint className="h-4 w-4" /> Evidence
                </span>
              }
            />
            <CardBody className="space-y-2 text-xs">
              <dl className="grid grid-cols-[90px_1fr] gap-y-1.5">
                <dt className="text-muted">Captured</dt>
                <dd>{dateTime(ev.capturedAt)}</dd>
                <dt className="text-muted">Target</dt>
                <dd className="break-all font-mono">
                  {ev.target.method} {ev.target.url}
                </dd>
                <dt className="text-muted">Seed</dt>
                <dd className="font-mono">
                  {f.seed_id ?? '—'} · lib v{(ev.attack.libraryVersion as string) ?? '?'}
                </dd>
                <dt className="text-muted">Judge model</dt>
                <dd>{ev.campaign.judgeModel ?? 'none'}</dd>
                <dt className="text-muted">SHA-256</dt>
                <dd className="break-all font-mono text-[11px] text-muted">{f.evidence_sha256}</dd>
              </dl>
              <p className="text-faint">
                The evidence bundle is immutable once filed; the hash covers its canonical JSON.
              </p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
