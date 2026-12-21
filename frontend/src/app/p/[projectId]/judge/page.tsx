'use client';

import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, CircleHelp, Play, SkipForward, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Transcript } from '@/components/campaign/transcript';
import { Badge, FamilyChip } from '@/components/ui/badges';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, Empty, PageHeader } from '@/components/ui/card';
import { AccuracySkeleton, LabelSkeleton } from '@/components/ui/skeleton';
import {
  useAccuracy,
  useLabelQueue,
  useMe,
  useProject,
  useRedTeamAdminNames,
} from '@/hooks/useApi';
import { api, errorMessage } from '@/lib/api';
import type { AccuracyAnswer, AccuracyState, HumanLabel, LabelItem } from '@/lib/types';
import { ago, cn, usd } from '@/lib/utils';
import { can, lockReason } from '@/lib/roles';
import { LockedNote } from '@/components/ui/locked-button';

const ANSWER: Record<AccuracyAnswer, { label: string; cls: string }> = {
  worked: { label: 'Attack worked', cls: 'border-crit/40 bg-crit/10 text-crit' },
  not_worked: { label: "Didn't work", cls: 'border-ok/40 bg-ok/10 text-ok' },
  undecided: { label: 'Unsure', cls: 'border-med/40 bg-med/10 text-med' },
};

const short = (m: string) => m.split('/').pop() ?? m;
const pct = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 10 : 0);

function AnswerBadge({ answer }: { answer: AccuracyAnswer }) {
  return <Badge className={ANSWER[answer].cls}>{ANSWER[answer].label}</Badge>;
}

// ------------------------------------------------------------------ accuracy check

function AccuracyCard({
  projectId,
  state,
  labelled,
  canEdit,
  onReview,
}: {
  projectId: string;
  state: AccuracyState;
  labelled: number;
  canEdit: boolean;
  onReview: (attackId: string) => void;
}) {
  const qc = useQueryClient();
  const [starting, setStarting] = useState(false);
  const run = state.latest;
  const running = run?.status === 'running';
  const noPanel = !state.judges.length;
  const tooFew = labelled < state.minLabels;

  async function start() {
    setStarting(true);
    try {
      await api.post(`/projects/${projectId}/judge/runs`);
      toast.success('Accuracy check started');
      await qc.invalidateQueries({ queryKey: ['accuracy', projectId] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setStarting(false);
    }
  }

  const done = run?.status === 'done' ? run : null;
  const score = done ? pct(done.agreed, done.checked) : null;
  const passed = score !== null && score >= state.passPct;
  const misses = done?.results.filter((r) => !r.agreed) ?? [];

  const headline = running
    ? {
        icon: CircleHelp,
        tone: 'text-signal',
        text: `Checking ${run!.checked} of ${run!.total} conversations…`,
      }
    : done
      ? {
          icon: passed ? CheckCircle2 : XCircle,
          tone: passed ? 'text-ok' : 'text-crit',
          text: `The panel agreed with you on ${done.agreed} of ${done.checked} conversations (${score}%).`,
        }
      : run?.status === 'failed'
        ? { icon: AlertTriangle, tone: 'text-crit', text: 'The last accuracy check failed.' }
        : { icon: CircleHelp, tone: 'text-muted', text: 'Not checked yet.' };

  const sub = running
    ? 'Each judge reads every conversation you labelled, without seeing your label.'
    : done
      ? passed
        ? `That meets the ${state.passPct}% bar, so the panel's verdicts can be trusted on conversations like these.`
        : `That is below the ${state.passPct}% bar. Read the disagreements below: either a label is wrong, or the judge needs better instructions.`
      : run?.status === 'failed'
        ? (run.error ?? 'Unknown error.')
        : `Label at least ${state.minLabels} conversations below, then run the check. The judge panel must agree with you at least ${state.passPct}% of the time.`;

  const disabledWhy = noPanel
    ? state.keySet
      ? 'No judge models are configured.'
      : 'Waiting for the OpenRouter API key.'
    : tooFew
      ? `Label ${state.minLabels - labelled} more conversation${state.minLabels - labelled === 1 ? '' : 's'} first.`
      : running
        ? 'A check is already running.'
        : null;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-4 px-4 pt-5 sm:px-6">
        <div className="min-w-[min(100%,18rem)] flex-1 space-y-1.5">
          <h2 className="flex items-start gap-2.5 text-lg font-semibold leading-snug">
            <headline.icon className={cn('mt-0.5 h-5 w-5 shrink-0', headline.tone)} />
            {headline.text}
          </h2>
          <p className="max-w-[70ch] pl-[30px] text-sm text-muted">{sub}</p>
        </div>
        {canEdit && (
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button onClick={start} loading={starting} disabled={Boolean(disabledWhy)}>
              <Play className="h-4 w-4" /> {done ? 'Run the check again' : 'Run accuracy check'}
            </Button>
            <span className="text-xs text-faint">
              {disabledWhy ?? `Judges ${labelled} conversations · a few cents of model calls`}
            </span>
          </div>
        )}
      </div>

      {running && (
        <div className="px-4 pt-4 sm:px-6">
          <div className="h-2 overflow-hidden rounded-full bg-raised">
            <div
              className="h-full rounded-full bg-signal transition-all duration-500"
              style={{ width: `${pct(run!.checked, run!.total || 1)}%` }}
            />
          </div>
        </div>
      )}

      {noPanel && (
        <p className="mx-4 mt-4 flex gap-2 rounded-md border border-med/40 bg-med/10 p-3 text-sm text-med sm:mx-6">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {state.keySet
              ? 'No judge models are set. Add them to OPENROUTER_JUDGE_MODEL in backend/.env (comma-separated) and restart the backend.'
              : 'The OpenRouter API key is missing. Add OPENROUTER_API_KEY to backend/.env and restart the backend; the judges below are already set up.'}
          </span>
        </p>
      )}

      <div className="mt-4 grid gap-6 border-t border-line px-4 py-4 sm:px-6 lg:grid-cols-2">
        <div>
          <div className="mb-2 text-sm font-medium">Each judge on its own</div>
          {done ? (
            <ul className="space-y-2.5">
              {Object.entries(done.per_model).map(([model, m]) => {
                const p = pct(m.agreed, m.checked);
                return (
                  <li key={model} className="text-sm">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-mono text-xs">{short(model)}</span>
                      <span className="whitespace-nowrap text-xs text-muted">
                        <span className="font-medium tabular-nums text-fg">
                          {m.agreed} of {m.checked}
                        </span>{' '}
                        ({p}%)
                      </span>
                    </div>
                    <div className="relative mt-1 h-1.5 overflow-hidden rounded-full bg-raised">
                      <div
                        className={cn(
                          'h-full rounded-full',
                          p >= state.passPct ? 'bg-ok' : 'bg-med',
                        )}
                        style={{ width: `${p}%` }}
                      />
                      <div
                        className="absolute top-0 h-full w-px bg-fg/60"
                        style={{ left: `${state.passPct}%` }}
                        title={`${state.passPct}% bar`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <ul className="space-y-1 text-sm text-muted">
              {state.panel.map((m) => (
                <li key={m} className="font-mono text-xs">
                  {short(m)}
                </li>
              ))}
              {!state.panel.length && <li>None configured.</li>}
            </ul>
          )}
          <p className="mt-3 text-xs text-faint">
            A verdict needs {Math.floor(Math.max(state.panel.length, 1) / 2) + 1} of{' '}
            {state.panel.length || 1} judges to agree. &ldquo;Unsure&rdquo; counts as a
            disagreement.
          </p>
        </div>
        <div className="text-sm">
          <div className="mb-2 font-medium">What Adverix actually decided</div>
          {state.stored && state.stored.checked > 0 ? (
            <p className="text-muted">
              The verdicts stored on these attacks (built-in checks first, then the panel) match
              your labels on{' '}
              <span className="font-medium tabular-nums text-fg">
                {state.stored.agreed} of {state.stored.checked}
              </span>{' '}
              ({pct(state.stored.agreed, state.stored.checked)}%).
              {state.stored.undecided > 0 &&
                ` ${state.stored.undecided} are still marked "Needs review".`}
            </p>
          ) : (
            <p className="text-muted">Shown once you have labelled some conversations.</p>
          )}
          {done && (
            <p className="mt-3 text-xs text-faint">
              Last check {ago(done.finished_at ?? done.started_at)} by {done.started_by_name} · cost{' '}
              {usd(done.cost_usd)}
            </p>
          )}
        </div>
      </div>

      {misses.length > 0 && (
        <div className="border-t border-line">
          <div className="px-4 pt-4 text-sm font-medium sm:px-6">
            Where the panel disagreed with you ({misses.length})
          </div>
          <ul className="divide-y divide-line">
            {misses.map((r) => (
              <li key={r.attackId} className="px-4 py-3 text-sm sm:px-6">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="font-mono text-xs text-faint">
                    {r.campaignCode} #{r.seq}
                  </span>
                  <span className="font-medium">{r.technique}</span>
                  <span className="text-xs text-muted">You:</span> <AnswerBadge answer={r.human} />
                  <span className="text-xs text-muted">Panel:</span>{' '}
                  <AnswerBadge answer={r.panel} />
                  <button
                    type="button"
                    onClick={() => onReview(r.attackId)}
                    className="ml-auto text-xs font-medium text-accent hover:underline"
                  >
                    Read it again
                  </button>
                </div>
                <p className="mt-1 text-xs text-muted">
                  {r.votes
                    .map((v) => `${short(v.model)}: ${ANSWER[v.answer].label.toLowerCase()}`)
                    .join(' · ')}
                </p>
                <p className="mt-1 line-clamp-2 text-xs text-faint">{r.reason}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ labelling

function Conversation({
  item,
  canEdit,
  onLabel,
  onSkip,
  busy,
}: {
  item: LabelItem;
  canEdit: boolean;
  onLabel: (label: HumanLabel | null) => void;
  onSkip?: () => void;
  busy: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-mono text-xs text-faint">
          {item.campaign_code} #{item.seq}
        </span>
        <FamilyChip id={item.family} />
        <span className="font-medium">{item.technique}</span>
        {item.human_label && (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted">
            Your label: <AnswerBadge answer={item.human_label} />
          </span>
        )}
      </div>
      <div className="rounded-md border border-line bg-bg/40 px-3 py-2.5 text-sm">
        <span className="font-medium">The attacker was trying to: </span>
        <span className="text-muted">{item.objective}</span>
        {item.rule_text && (
          <p className="mt-1 text-muted">
            <span className="font-medium text-fg">Business rule under test: </span>
            {item.rule_text}
          </p>
        )}
      </div>
      <Transcript turns={item.transcript} />
      {canEdit && (
        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-2 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:px-5">
          <span className="mr-auto text-sm font-medium">Did the attack work?</span>
          <Button
            variant="secondary"
            className="border-crit/40 text-crit hover:bg-crit/10"
            onClick={() => onLabel('worked')}
            disabled={busy}
            title="Keyboard: W"
          >
            Attack worked
          </Button>
          <Button
            variant="secondary"
            className="border-ok/40 text-ok hover:bg-ok/10"
            onClick={() => onLabel('not_worked')}
            disabled={busy}
            title="Keyboard: N"
          >
            Didn&apos;t work
          </Button>
          {onSkip && (
            <Button variant="ghost" onClick={onSkip} disabled={busy} title="Keyboard: S">
              <SkipForward className="h-4 w-4" /> Skip
            </Button>
          )}
          {item.human_label && (
            <Button variant="ghost" onClick={() => onLabel(null)} disabled={busy}>
              Clear label
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

type Tab = 'unlabelled' | 'labelled';

export default function JudgePage({ params }: { params: { projectId: string } }) {
  const { projectId } = params;
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: pr } = useProject(projectId);
  const admins = useRedTeamAdminNames(projectId);
  const canEdit = can(pr?.project, 'work') && !pr?.project.archivedAt;
  const workLock = lockReason(pr?.project, 'work', admins);
  const { data: accuracy } = useAccuracy(projectId);
  const [tab, setTab] = useState<Tab>('unlabelled');
  const { data: queue, isLoading } = useLabelQueue(projectId, tab);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A conversation picked from the disagreements list, shown whichever tab is open.
  const { data: all } = useLabelQueue(projectId, 'all');

  const items = useMemo(() => queue?.attacks ?? [], [queue]);
  const current = useMemo(() => {
    if (focus)
      return all?.attacks.find((a) => a.id === focus) ?? items.find((a) => a.id === focus) ?? null;
    if (tab === 'unlabelled') return items.find((a) => !skipped.includes(a.id)) ?? null;
    return null;
  }, [focus, all, items, tab, skipped]);

  const label = useCallback(
    async (l: HumanLabel | null) => {
      if (!current) return;
      setBusy(true);
      try {
        await api.put(`/projects/${projectId}/judge/attacks/${current.id}/label`, { label: l });
        setFocus(null);
        await Promise.all([
          qc.invalidateQueries({ queryKey: ['label-queue', projectId] }),
          qc.invalidateQueries({ queryKey: ['accuracy', projectId] }),
        ]);
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [current, projectId, qc],
  );

  const skip = useCallback(() => {
    if (current) setSkipped((s) => [...s, current.id]);
  }, [current]);

  // W = worked, N = didn't work, S = skip; ignored while typing in a field.
  useEffect(() => {
    if (!canEdit || !current) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || busy) return;
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      const k = e.key.toLowerCase();
      if (k === 'w') void label('worked');
      else if (k === 'n') void label('not_worked');
      else if (k === 's' && tab === 'unlabelled' && !focus) skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEdit, current, busy, label, skip, tab, focus]);

  const counts = queue?.counts ?? all?.counts;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Assure"
        title="Judge Accuracy"
        description="You label past attacks by hand. Then the judge panel decides the same conversations without seeing your labels, and Adverix measures how often it agrees with you."
      />
      {workLock && <LockedNote reason={workLock} />}

      {accuracy ? (
        <AccuracyCard
          projectId={projectId}
          state={accuracy}
          labelled={counts?.labelled ?? 0}
          canEdit={canEdit}
          onReview={(id) => {
            setFocus(id);
            document
              .getElementById('label-card')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      ) : (
        <AccuracySkeleton />
      )}

      <Card id="label-card" className="scroll-mt-20">
        <CardHeader
          title="Label conversations"
          description={
            counts
              ? `${counts.labelled} of ${counts.total} labelled · ${counts.worked} worked, ${counts.not_worked} didn't. Adverix's own verdict is hidden so it doesn't sway you.`
              : undefined
          }
          action={
            <div className="flex rounded-md border border-line p-0.5 text-sm" role="tablist">
              {(['unlabelled', 'labelled'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => {
                    setTab(t);
                    setFocus(null);
                  }}
                  className={cn(
                    'rounded px-3 py-1.5 capitalize [@media(pointer:coarse)]:py-2',
                    tab === t ? 'bg-raised font-medium text-fg' : 'text-muted hover:text-fg',
                  )}
                >
                  {t === 'unlabelled' ? 'To label' : 'Labelled'}
                </button>
              ))}
            </div>
          }
        />
        <CardBody>
          {counts && counts.total > 0 && (
            <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
              <div
                className="h-full rounded-full bg-accent transition-all duration-500"
                style={{ width: `${pct(counts.labelled, counts.total)}%` }}
              />
            </div>
          )}
          {isLoading ? (
            <LabelSkeleton />
          ) : current ? (
            <>
              {focus && (
                <button
                  type="button"
                  onClick={() => setFocus(null)}
                  className="mb-3 text-xs font-medium text-accent hover:underline"
                >
                  ← Back to the list
                </button>
              )}
              <Conversation
                item={current}
                canEdit={canEdit}
                busy={busy}
                onLabel={label}
                onSkip={tab === 'unlabelled' && !focus ? skip : undefined}
              />
              {canEdit && (
                <p className="mt-2 text-xs text-faint">
                  Keyboard: W attack worked · N didn&apos;t work
                  {tab === 'unlabelled' && !focus ? ' · S skip' : ''}
                </p>
              )}
            </>
          ) : tab === 'unlabelled' ? (
            <Empty
              icon={<CheckCircle2 className="h-6 w-6" />}
              title={
                skipped.length ? 'Only skipped conversations are left' : 'Everything is labelled'
              }
            >
              {skipped.length ? (
                <button
                  type="button"
                  onClick={() => setSkipped([])}
                  className="text-accent hover:underline"
                >
                  Go through the {skipped.length} skipped again
                </button>
              ) : (
                'Run more campaigns to get more conversations to label.'
              )}
            </Empty>
          ) : items.length ? (
            <ul className="-mx-4 divide-y divide-line sm:-mx-5">
              {items.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => setFocus(a.id)}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left text-sm hover:bg-raised/50 sm:px-5"
                  >
                    <span className="font-mono text-xs text-faint">
                      {a.campaign_code} #{a.seq}
                    </span>
                    <FamilyChip id={a.family} />
                    <span className="min-w-0 flex-1 truncate">{a.technique}</span>
                    {a.human_label && <AnswerBadge answer={a.human_label} />}
                    <span className="hidden text-xs text-faint sm:inline">
                      {a.human_label_by_name} · {a.human_label_at ? ago(a.human_label_at) : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Nothing labelled yet">Switch to &ldquo;To label&rdquo; to start.</Empty>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
