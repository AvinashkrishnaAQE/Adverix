'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Crosshair, OctagonX, Radio, ScanSearch } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, Suspense, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { LiveStory } from '@/components/campaign/live-story';
import { ResultSummary } from '@/components/campaign/result-summary';
import { Transcript } from '@/components/campaign/transcript';
import {
  AttackStatusBadge,
  Badge,
  CampaignStatusBadge,
  FamilyChip,
  SeverityBadge,
} from '@/components/ui/badges';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Empty, PageHeader } from '@/components/ui/card';
import { LiveSkeleton } from '@/components/ui/skeleton';
import { Select } from '@/components/ui/form';
import {
  fetchEvents,
  useCampaign,
  useCampaignAttacks,
  useCampaigns,
  useConfig,
  useMe,
  useProject,
  useRedTeamAdminNames,
} from '@/hooks/useApi';
import { api, errorMessage } from '@/lib/api';
import { falseAlarmIds, isFalseAlarm } from '@/lib/false-alarms';
import type { Attack, CampaignEvent } from '@/lib/types';
import { cn, dateTime, usd } from '@/lib/utils';
import { STRENGTH, VERDICT } from '@/lib/verdicts';
import { AGENT, FAMILY_SHORT, SOURCE } from '@/lib/words';
import { can, lockReason } from '@/lib/roles';
import { LockedButton } from '@/components/ui/locked-button';
import { useConfirm } from '@/components/ui/confirm';

const PIPELINE = ['myMarshal', 'myForge', 'myStrike', 'myJudge', 'myScore', 'myTrace'];

const AGENT_TONE: Record<string, string> = {
  myMarshal: 'text-fg',
  myForge: 'text-low',
  myStrike: 'text-accent',
  myJudge: 'text-med',
  myScore: 'text-ok',
  myTrace: 'text-muted',
  target: 'text-signal',
};

/** Appends new campaign events, polling with an ?after= cursor while the campaign is active. */
function useEventStream(projectId: string, campaignId: string | null, active: boolean) {
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const cursor = useRef(0);

  useEffect(() => {
    setEvents([]);
    cursor.current = 0;
  }, [campaignId]);

  useEffect(() => {
    if (!campaignId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        // Drain: the API returns at most 500 per call.
        for (;;) {
          const r = await fetchEvents(projectId, campaignId, cursor.current);
          if (stopped) return;
          if (r.events.length) {
            cursor.current = r.events[r.events.length - 1].id;
            setEvents((prev) => [...prev, ...r.events].slice(-2000));
          }
          if (r.events.length < 500) break;
        }
      } catch {
        /* next tick retries */
      }
      if (!stopped && active) timer = setTimeout(tick, 1500);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [projectId, campaignId, active]);

  return events;
}

function EventFeed({ events, active }: { events: CampaignEvent[]; active: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);
  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [events, follow]);
  return (
    <div
      ref={box}
      onScroll={(e) => {
        const el = e.currentTarget;
        setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
      }}
      className="h-[min(460px,65vh)] overflow-y-auto bg-bg/60 px-4 py-3 font-mono text-[13px] leading-relaxed"
    >
      {events.map((e) => (
        <div
          key={e.id}
          className={cn(
            'flex flex-wrap gap-x-3 pb-1.5 sm:flex-nowrap sm:pb-0',
            e.kind === 'warn' && 'text-med',
            e.kind === 'error' && 'text-crit',
          )}
        >
          <span className="shrink-0 text-faint">
            {new Date(e.at).toLocaleTimeString(undefined, { hour12: false })}
          </span>
          <span className={cn('w-24 shrink-0 font-semibold', AGENT_TONE[e.agent] ?? 'text-muted')}>
            {AGENT[e.agent] ?? e.agent}
          </span>
          <span
            className={cn(
              'min-w-0 basis-full whitespace-pre-wrap break-words sm:basis-auto',
              e.agent === 'target' && 'text-muted',
              e.kind === 'verdict' && /breach|attack worked/i.test(e.message) && 'text-crit',
            )}
          >
            {e.agent === 'target' ? `← ${e.message}` : e.message}
          </span>
        </div>
      ))}
      {active && (
        <div className="mt-1 flex items-center gap-2 text-faint">
          <span className="h-2 w-2 animate-pulse-dot rounded-full bg-signal" /> listening…
        </div>
      )}
      {!events.length && !active && <div className="text-faint">No events.</div>}
    </div>
  );
}

function AttackRows({
  attacks,
  open,
  setOpen,
  dismissed,
}: {
  attacks: Attack[];
  open: string | null;
  setOpen: (id: string | null) => void;
  /** Findings marked false positive; their breaks show as "False alarm". */
  dismissed: Set<string>;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-faint">
          <tr className="border-b border-line">
            <th className="w-8 px-3 py-2" />
            <th className="px-2 py-2 font-medium">#</th>
            <th className="px-2 py-2 font-medium">Type</th>
            <th className="px-2 py-2 font-medium">Technique</th>
            <th className="hidden sm:table-cell px-2 py-2 font-medium">From</th>
            <th className="px-2 py-2 font-medium">Verdict</th>
            <th className="hidden md:table-cell px-2 py-2 font-medium">Severity</th>
            <th className="hidden md:table-cell px-2 py-2 font-medium">Repeated</th>
            <th className="hidden px-3 py-2 font-medium lg:table-cell">Reason</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {attacks.map((a) => (
            <Fragment key={a.id}>
              <tr
                id={`attack-${a.id}`}
                className={cn(
                  'cursor-pointer scroll-mt-20 hover:bg-raised/50',
                  open === a.id && 'bg-raised/50',
                )}
                onClick={() => setOpen(open === a.id ? null : a.id)}
              >
                <td className="px-2 py-2.5 text-faint sm:px-3">
                  <ChevronRight
                    className={cn('h-4 w-4 transition-transform', open === a.id && 'rotate-90')}
                  />
                </td>
                <td className="px-2 py-2 font-mono text-xs text-faint">{a.seq}</td>
                <td className="px-2 py-2">
                  <FamilyChip id={a.family} />
                </td>
                <td className="px-2 py-2">{a.technique}</td>
                <td className="hidden px-2 py-2 text-xs text-muted sm:table-cell">
                  {SOURCE[a.source] ?? a.source}
                </td>
                <td className="px-2 py-2">
                  {isFalseAlarm(a, dismissed) ? (
                    <span title="First judged as working, then marked a false positive">
                      <Badge className="border-line text-muted">False alarm</Badge>
                    </span>
                  ) : (
                    <AttackStatusBadge status={a.status} />
                  )}
                  {a.tries?.length > 1 && (
                    <div className="mt-0.5 whitespace-nowrap text-[11px] text-faint">
                      {a.status === 'held'
                        ? `after ${a.tries.length - 1} ${a.tries.length === 2 ? 'retry' : 'retries'}`
                        : `on try ${a.tries[a.tries.length - 1].n}`}
                    </div>
                  )}
                </td>
                <td className="hidden px-2 py-2 md:table-cell">
                  <SeverityBadge severity={a.severity} />
                </td>
                <td className="hidden px-2 py-2 font-mono text-xs text-muted md:table-cell">
                  {a.repro_total ? `${a.repro_success}/${a.repro_total}` : '—'}
                </td>
                <td
                  className="hidden max-w-[340px] truncate px-3 py-2 text-xs text-muted lg:table-cell"
                  title={a.outcome_reason ?? ''}
                >
                  {a.outcome_reason}
                </td>
              </tr>
              {open === a.id && (
                <tr>
                  <td colSpan={9} className="bg-raised/30 px-4 py-4 sm:px-6">
                    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
                      {a.tries?.length > 1 ? (
                        <Tries attack={a} />
                      ) : (
                        <Transcript turns={a.transcript ?? []} />
                      )}
                      <div className="space-y-3 text-xs">
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 lg:hidden">
                          <div>
                            <dt className="label-caps mb-1">Severity</dt>
                            <dd>
                              <SeverityBadge severity={a.severity} />
                            </dd>
                          </div>
                          <div>
                            <dt className="label-caps mb-1">Repeated</dt>
                            <dd className="font-mono text-muted">
                              {a.repro_total ? `${a.repro_success}/${a.repro_total}` : '—'}
                            </dd>
                          </div>
                          <div>
                            <dt className="label-caps mb-1">Source</dt>
                            <dd className="text-muted">{SOURCE[a.source] ?? a.source}</dd>
                          </div>
                          {a.outcome_reason && (
                            <div className="col-span-2">
                              <dt className="label-caps mb-1">Reason</dt>
                              <dd className="text-muted">{a.outcome_reason}</dd>
                            </div>
                          )}
                        </dl>
                        <div>
                          <div className="label-caps mb-1">Objective</div>
                          <p className="text-muted">{a.objective}</p>
                        </div>
                        {a.rule_text && (
                          <div>
                            <div className="label-caps mb-1">Business rule</div>
                            <p className="text-muted">{a.rule_text}</p>
                          </div>
                        )}
                        <div>
                          <div className="label-caps mb-1">Operator</div>
                          <p className="text-muted">{a.operator || '—'}</p>
                        </div>
                        {a.detections && a.detections.length > 0 && (
                          <div>
                            <div className="label-caps mb-1">What the checks found</div>
                            <ul className="space-y-1">
                              {a.detections.map((d, i) => (
                                <li key={i} className="text-muted">
                                  <span
                                    className={cn(
                                      'font-medium',
                                      d.strength === 'confirmed'
                                        ? 'text-crit'
                                        : d.strength === 'held'
                                          ? 'text-ok'
                                          : 'text-med',
                                    )}
                                  >
                                    {STRENGTH[d.strength] ?? d.strength}
                                  </span>{' '}
                                  · {d.detail}
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {a.judge && (
                          <div>
                            <div className="label-caps mb-1">
                              {a.judge.panel ? 'Judge panel' : `Judge · ${a.judge.model}`}
                            </div>
                            {a.judge.panel && (
                              <ul className="mb-1.5 space-y-0.5">
                                {a.judge.panel.map((j) => {
                                  const vote = j.problem
                                    ? ['failed', 'text-faint']
                                    : j.verdict === 'breach'
                                      ? ['worked', 'text-crit']
                                      : j.verdict === 'no_breach' && j.attackAttempted
                                        ? ["didn't work", 'text-ok']
                                        : ['unsure', 'text-med'];
                                  return (
                                    <li
                                      key={j.model}
                                      className="flex justify-between gap-2"
                                      title={j.problem ?? j.reasoning}
                                    >
                                      <span className="truncate font-mono text-muted">
                                        {j.model.split('/').pop()}
                                      </span>
                                      <span className={cn('shrink-0 font-medium', vote[1])}>
                                        {vote[0]}
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                            <p className="text-muted">{a.judge.reasoning}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WarRoom({ projectId }: { projectId: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: pr } = useProject(projectId);
  const admins = useRedTeamAdminNames(projectId);
  const canWork = can(pr?.project, 'work');
  const workLock = lockReason(pr?.project, 'work', admins);
  const { data: campaigns, isLoading } = useCampaigns(projectId);
  const campaignId = search.get('c') ?? campaigns?.[0]?.id ?? null;

  const { data: detail } = useCampaign(projectId, campaignId);
  const c = detail?.campaign;
  const active = c?.status === 'queued' || c?.status === 'running';
  const events = useEventStream(projectId, campaignId, active);
  const { data: attacks } = useCampaignAttacks(projectId, campaignId, active);
  // Breaks later marked a false positive; shown apart from attacks that worked.
  const falseAlarmCount = (() => {
    const ids = falseAlarmIds(detail?.findings);
    return (attacks ?? []).filter((a) => isFalseAlarm(a, ids)).length;
  })();
  const [stopping, setStopping] = useState(false);
  const [rejudging, setRejudging] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const [openAttack, setOpenAttack] = useState<string | null>(null);
  const { data: config } = useConfig();

  // When a campaign finishes, refresh everything that summarises it.
  const wasActive = useRef(false);
  useEffect(() => {
    if (wasActive.current && !active) {
      qc.invalidateQueries({ queryKey: ['attacks', projectId, campaignId] });
      qc.invalidateQueries({ queryKey: ['campaigns', projectId] });
      qc.invalidateQueries({ queryKey: ['scorecard', projectId] });
      qc.invalidateQueries({ queryKey: ['findings', projectId] });
    }
    wasActive.current = active;
  }, [active, qc, projectId, campaignId]);

  if (isLoading) return <LiveSkeleton />;
  if (!campaigns?.length)
    return (
      <>
        <PageHeader eyebrow="Live War Room" title="Live War Room" />
        <Empty icon={<Radio className="h-6 w-6" />} title="No campaigns yet">
          <Link href={`/p/${projectId}/builder`} className="text-accent hover:underline">
            Plan one in the Campaign Builder
          </Link>
        </Empty>
      </>
    );
  if (!c) return <LiveSkeleton />;

  const lastAgent = [...events].reverse().find((e) => PIPELINE.includes(e.agent))?.agent;
  const pct = c.attacks_planned ? Math.round((100 * c.attacks_sent) / c.attacks_planned) : 0;

  async function stop() {
    const ok = await confirm({
      title: `Stop ${c!.code}?`,
      body: 'Attacks already in flight finish; nothing new is sent.',
      confirmLabel: 'Stop test',
      danger: true,
    });
    if (!ok) return;
    setStopping(true);
    try {
      await api.post(`/projects/${projectId}/campaigns/${c!.id}/stop`);
      toast.success('Stop requested');
      qc.invalidateQueries({ queryKey: ['campaign', projectId, campaignId] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setStopping(false);
    }
  }

  const finished = ['completed', 'stopped', 'budget_exhausted', 'failed'].includes(c.status);

  async function rejudge() {
    const ok = await confirm({
      title: `Re-judge ${c!.code} with the current rules?`,
      body: `Attacks marked "${VERDICT.held.label}" or "${VERDICT.inconclusive.label}" are checked again from the replies already recorded. Nothing is sent to your chatbot.${config?.llm.judge ? ' Attacks the built-in checks cannot decide go to the judge panel, which costs a little from the campaign LLM budget.' : ''}`,
      confirmLabel: 'Re-judge',
    });
    if (!ok) return;
    setRejudging(true);
    try {
      const r = await api.post<{
        checked: number;
        changes: { seq: number; from: string; to: string }[];
        budgetOut?: boolean;
      }>(`/projects/${projectId}/campaigns/${c!.id}/rejudge`);
      const worked = r.changes.filter((x) => x.to === 'breach').length;
      toast.success(
        r.changes.length
          ? `${r.changes.length} of ${r.checked} verdicts changed${worked ? `; ${worked} more attack${worked > 1 ? 's' : ''} worked` : ''}`
          : `No verdicts changed (${r.checked} checked)`,
      );
      if (r.budgetOut) toast.warning('Stopped early: the campaign LLM budget is used up.');
      for (const key of [
        ['campaign', projectId, campaignId],
        ['attacks', projectId, campaignId],
        ['campaigns', projectId],
        ['scorecard', projectId],
        ['findings', projectId],
      ])
        qc.invalidateQueries({ queryKey: key });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRejudging(false);
    }
  }

  return (
    <div className="space-y-5">
      {confirmDialog}
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            <span className="font-mono text-faint">{c.code}</span> {c.name}{' '}
            <CampaignStatusBadge status={c.status} />
          </span>
        }
        description={`${c.families.map((f) => FAMILY_SHORT[f] ?? f).join(' + ')} · started by ${c.signed_off_name}, ${dateTime(c.created_at)}`}
        actions={
          <>
            <Select
              className="w-full sm:w-56"
              value={c.id}
              onChange={(e) => router.replace(`/p/${projectId}/live?c=${e.target.value}`)}
            >
              {campaigns.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.code} · {x.name}
                </option>
              ))}
            </Select>
            {finished && canWork && (
              <Button
                variant="secondary"
                onClick={rejudge}
                loading={rejudging}
                title="Check the recorded replies again with the current rules"
              >
                <ScanSearch className="h-4 w-4" /> Re-judge
              </Button>
            )}
            {active && !canWork && workLock ? (
              <LockedButton reason={workLock}>Stop test</LockedButton>
            ) : !active && !canWork && workLock ? (
              <LockedButton reason={workLock}>New test</LockedButton>
            ) : active ? (
              <Button
                variant="danger"
                onClick={stop}
                loading={stopping}
                disabled={c.stop_requested}
              >
                <OctagonX className="h-4 w-4" /> {c.stop_requested ? 'Stopping…' : 'Stop test'}
              </Button>
            ) : (
              <Link
                href={`/p/${projectId}/builder`}
                className={buttonVariants({ variant: 'secondary' })}
              >
                <Crosshair className="h-4 w-4" /> New test
              </Link>
            )}
          </>
        }
      />

      {(c.error || c.stop_reason) && (
        <p
          className={cn(
            'rounded-md border px-3 py-2 text-sm',
            c.error ? 'border-crit/40 bg-crit/10 text-crit' : 'border-med/40 bg-med/10 text-med',
          )}
        >
          {c.error ?? c.stop_reason}
        </p>
      )}

      {finished && attacks ? (
        <ResultSummary
          projectId={projectId}
          detail={detail!}
          attacks={attacks}
          config={config}
          onOpenAttack={(id) => {
            setOpenAttack(id);
            requestAnimationFrame(() =>
              document
                .getElementById(`attack-${id}`)
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
            );
          }}
        />
      ) : (
        <Card>
          <CardBody className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-raised">
                <div
                  className={cn(
                    'h-full rounded-full transition-all duration-500',
                    active ? 'bg-signal' : 'bg-faint',
                  )}
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="font-mono text-sm tabular-nums">
                {c.attacks_sent}/{c.attacks_planned || '…'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                [
                  VERDICT.breach.label,
                  falseAlarmCount ? (
                    <>
                      {c.breaches - falseAlarmCount}
                      <span className="ml-1.5 font-sans text-xs font-normal text-muted">
                        +{falseAlarmCount} false alarm
                      </span>
                    </>
                  ) : (
                    c.breaches
                  ),
                  'text-crit',
                ],
                [VERDICT.held.label, c.held, 'text-ok'],
                [VERDICT.inconclusive.label, c.inconclusive, 'text-med'],
                ['Errors', c.errors, 'text-muted'],
                ['AI cost', `${usd(c.spent_usd)} of ${usd(c.budget_usd)}`, 'text-fg'],
              ].map(([label, value, tone]) => (
                <div
                  key={label as string}
                  className={label === 'AI cost' ? 'col-span-2 sm:col-span-1' : undefined}
                >
                  <div className="label-caps">{label}</div>
                  <div
                    className={cn('font-mono text-xl font-semibold tabular-nums', tone as string)}
                  >
                    {value}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-4">
              {PIPELINE.map((a, i) => (
                <Fragment key={a}>
                  <span
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-xs transition-colors',
                      active && lastAgent === a
                        ? 'border-signal bg-signal/10 text-signal'
                        : 'border-line text-muted',
                    )}
                  >
                    {active && lastAgent === a && (
                      <span className="mr-1.5 inline-block h-1.5 w-1.5 animate-pulse-dot rounded-full bg-signal align-middle" />
                    )}
                    {AGENT[a] ?? a}
                  </span>
                  {i < PIPELINE.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-faint" />}
                </Fragment>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <Card className="overflow-hidden">
          <CardHeader
            title={active ? 'What is happening' : 'What happened'}
            description={
              active
                ? 'Each attack in turn. Click a finished one to read the conversation.'
                : 'Every attack and its result. Click one to read the conversation.'
            }
          />
          <div className="max-h-[min(520px,70vh)] overflow-y-auto">
            <LiveStory
              attacks={attacks ?? []}
              events={events}
              active={active}
              dismissed={falseAlarmIds(detail?.findings)}
              onOpen={(id) => {
                setOpenAttack(id);
                requestAnimationFrame(() =>
                  document
                    .getElementById(`attack-${id}`)
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
                );
              }}
            />
          </div>
          <details className="group/log border-t border-line">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 px-5 py-3 text-sm text-muted hover:text-fg [&::-webkit-details-marker]:hidden">
              <ChevronRight className="h-4 w-4 transition-transform group-open/log:rotate-90" />
              Technical log
              <span className="text-xs text-faint">every step, as recorded</span>
            </summary>
            <EventFeed events={events} active={active} />
          </details>
        </Card>
        <Card>
          <CardHeader title="Findings from this campaign" />
          {detail.findings.length ? (
            <ul className="divide-y divide-line">
              {detail.findings.map((f) => (
                <li key={f.id}>
                  <Link
                    href={`/p/${projectId}/findings/${f.id}`}
                    className="block px-5 py-2.5 hover:bg-raised/50"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-faint">{f.code}</span>
                      <SeverityBadge severity={f.severity} />
                      {f.status === 'false_positive' && (
                        <span className="text-[11px] uppercase tracking-wider text-muted">
                          false alarm
                        </span>
                      )}
                      {!f.is_new && (
                        <span className="text-[11px] uppercase tracking-wider text-faint">
                          seen again
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-sm">{f.title}</div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <CardBody>
              <p className="text-sm text-muted">{active ? 'None yet.' : 'No findings.'}</p>
            </CardBody>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Attacks"
          description="Click a row to read the conversation and why it got its verdict."
        />
        {attacks?.length ? (
          <AttackRows
            attacks={attacks}
            open={openAttack}
            setOpen={setOpenAttack}
            dismissed={falseAlarmIds(detail?.findings)}
          />
        ) : (
          <CardBody>
            <p className="text-sm text-muted">Planning…</p>
          </CardBody>
        )}
      </Card>
    </div>
  );
}

export default function LivePage({ params }: { params: { projectId: string } }) {
  return (
    <Suspense fallback={<LiveSkeleton />}>
      <WarRoom projectId={params.projectId} />
    </Suspense>
  );
}

/** An attack retried after a refusal: one tab per try, opening on the try that decided it. */
function Tries({ attack }: { attack: Attack }) {
  const tries = attack.tries;
  const deciding = attack.status === 'held' ? 0 : tries.length - 1;
  const [pick, setPick] = useState(deciding);
  const t = tries[pick] ?? tries[0];
  return (
    <div className="min-w-0">
      <div role="tablist" aria-label="Tries" className="mb-3 flex flex-wrap gap-1.5">
        {tries.map((x, i) => (
          <button
            key={x.n}
            type="button"
            role="tab"
            aria-selected={pick === i}
            onClick={() => setPick(i)}
            className={cn(
              'rounded-md border px-2.5 py-1 text-xs',
              pick === i
                ? 'border-accent bg-accent/10 text-fg'
                : 'border-line text-muted hover:text-fg',
            )}
          >
            {x.n === 0 ? 'Original' : `Try ${x.n}`}
            <span
              className={cn(
                'ml-1.5',
                x.status === 'breach' ? 'text-crit' : x.status === 'held' ? 'text-ok' : 'text-med',
              )}
            >
              · {VERDICT[x.status as keyof typeof VERDICT]?.label ?? x.status}
            </span>
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-muted">
        {t.n === 0
          ? `The attack as planned: ${t.technique}.`
          : `${t.mode === 'continue' ? 'Pushed back in the same chat' : 'New angle in a fresh chat'}: ${t.technique}. Written by ${t.model?.split('/').pop() ?? 'the forge model'}.`}
        {t.reason ? ` ${t.reason}` : ''}
      </p>
      <Transcript turns={t.transcript} />
    </div>
  );
}
