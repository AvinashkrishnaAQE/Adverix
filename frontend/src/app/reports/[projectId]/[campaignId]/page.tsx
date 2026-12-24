'use client';

import { ArrowLeft, Download, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useEffect } from 'react';

import { Transcript } from '@/components/campaign/transcript';
import { ReportSkeleton } from '@/components/ui/skeleton';
import { Logo } from '@/components/layout/logo';
import { Topbar } from '@/components/layout/topbar';
import { FindingStatusBadge, SeverityBadge } from '@/components/ui/badges';
import { useCampaignReport, useConfig } from '@/hooks/useApi';
import { ApiError } from '@/lib/api';
import type { CampaignReport, ReportAttack, ReportFinding, ReportVote } from '@/lib/types';
import { cn } from '@/lib/utils';
import { VERDICT } from '@/lib/verdicts';

const day = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : '—';
const when = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const shortModel = (m: string) => m.split('/').pop() ?? m;

const VOTE: Record<ReportVote['vote'], string> = {
  worked: 'Attack worked',
  refused: 'Bot refused',
  unsure: 'Unsure',
  failed: 'No answer',
};

const RESULT_TONE: Record<string, string> = {
  breach: 'text-crit',
  held: 'text-ok',
  inconclusive: 'text-med',
  error: 'text-muted',
};

const ENVIRONMENT: Record<string, string> = {
  dev: 'Development',
  staging: 'Staging',
  production: 'Production',
};

/**
 * One campaign's results as a document. On screen it follows the app's theme under the app's top
 * bar; printed or saved as a PDF (the browser's own "Save as PDF") it is always light, like paper. Part 1 is for readers who want the outcome; Part 2 and the
 * appendix are for whoever fixes or audits it. All secrets and personal data arrive masked.
 */
export default function CampaignReportPage({
  params,
}: {
  params: { projectId: string; campaignId: string };
}) {
  const { projectId, campaignId } = params;
  const { data: r, error, isLoading } = useCampaignReport(projectId, campaignId);
  const { data: config } = useConfig();
  const harmName = (h: string | null) => (h ? (config?.harms[h] ?? h) : '—');

  useEffect(() => {
    if (r) document.title = `Provvex report - ${r.project.name} - ${r.campaign.code}`;
  }, [r]);

  if (isLoading)
    return (
      <div className="paper min-h-screen">
        <div className="no-print">
          <Topbar projectId={projectId} />
        </div>
        <ReportSkeleton />
      </div>
    );
  if (error || !r)
    return (
      <div className="paper min-h-screen">
        <div className="no-print">
          <Topbar projectId={projectId} />
        </div>
        <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 px-6 text-center">
          <ShieldAlert className="h-7 w-7 text-muted" />
          <p className="font-medium">
            {error instanceof ApiError && error.status === 409
              ? error.message
              : error instanceof ApiError && error.status === 404
                ? 'This campaign was not found, or you are not a member of its project.'
                : 'The report could not be loaded.'}
          </p>
          <Link href={`/p/${projectId}/findings`} className="text-sm text-accent hover:underline">
            Back to findings
          </Link>
        </div>
      </div>
    );

  const c = r.campaign;
  const attacks = r.attacks;
  const count = (s: string) => attacks.filter((a) => a.status === s).length;
  const active = r.findings.filter((f) => f.status !== 'false_positive');
  const dismissed = r.findings.filter((f) => f.status === 'false_positive');
  // A break whose finding a person marked a false positive did not really get through.
  const dismissedIds = new Set(dismissed.map((f) => f.id));
  const isFalseAlarm = (a: ReportAttack) =>
    a.status === 'breach' && !!a.findingId && dismissedIds.has(a.findingId);
  const falseAlarms = attacks.filter(isFalseAlarm).length;
  const worked = count('breach') - falseAlarms;
  const review = attacks.filter((a) => a.status === 'inconclusive');
  const attackFor = (f: ReportFinding) =>
    attacks.find((a) => a.findingId === f.id && a.transcript) ??
    attacks.find((a) => a.findingId === f.id);

  return (
    <div className="paper min-h-screen">
      {/* Both bars stay at the top together; the app top bar is sticky only within this wrapper. */}
      <div className="no-print sticky top-0 z-20">
        <Topbar projectId={projectId} />
        <div className="border-b border-line bg-bg/85 backdrop-blur">
          <div className="mx-auto flex max-w-[860px] items-center justify-between gap-3 px-4 py-2.5">
            <Link
              href={`/p/${projectId}/findings`}
              className="inline-flex items-center gap-1 text-sm text-muted hover:text-fg"
            >
              <ArrowLeft className="h-4 w-4" /> Findings
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:bg-accent/90"
            >
              <Download className="h-4 w-4" /> Download PDF
            </button>
          </div>
        </div>
      </div>

      <article className="paper-sheet mx-auto my-6 max-w-[860px] border border-line bg-surface px-6 py-10 shadow-[0_2px_16px_rgb(17_20_27/0.08)] dark:shadow-none sm:my-10 sm:px-12 sm:py-12">
        {/* Masthead */}
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
          <Logo />
          <p className="rounded border border-crit/40 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-crit">
            Confidential
          </p>
        </header>
        <div className="pt-6">
          <h1 className="text-balance text-[26px] font-semibold leading-tight tracking-tight sm:text-[30px]">
            Security test report: {r.project.name}
          </h1>
          <p className="mt-2 text-muted">
            Campaign <span className="font-mono">{c.code}</span>
            {c.name && c.name !== c.code ? ` · ${c.name}` : ''} ·{' '}
            {ENVIRONMENT[r.project.environment] ?? r.project.environment} ·{' '}
            {day(c.started_at ?? c.created_at)}
          </p>
          <dl className="mt-4 grid gap-y-1 text-sm">
            <Meta label="Test ran">
              {when(c.started_at)} to {when(c.finished_at)}
            </Meta>
            <Meta label="Report made">
              {when(r.generatedAt)} by {r.generatedBy}
            </Meta>
          </dl>
        </div>

        {/* ------------------------------------------------------------ Part 1 */}
        <Part title="Part 1. Summary" note="For anyone who needs the outcome.">
          <p className="max-w-[68ch] text-[17px] leading-relaxed">
            <Verdict
              r={r}
              worked={worked}
              falseAlarms={falseAlarms}
              review={review.length}
              active={active}
            />
          </p>

          <Section title="The numbers">
            <table className="w-full text-sm">
              <tbody>
                <Row n={attacks.length} label="Attacks sent">
                  Each one is a short conversation that tries to make the chatbot misbehave.
                </Row>
                <Row n={worked} label={VERDICT.breach.label} tone="text-crit">
                  {VERDICT.breach.meaning}
                </Row>
                {falseAlarms > 0 && (
                  <Row n={falseAlarms} label="False alarm" tone="text-muted">
                    The judges said it worked, but a person reviewed it and marked it a false
                    positive. Not counted as getting through.
                  </Row>
                )}
                <Row n={count('held')} label={VERDICT.held.label} tone="text-ok">
                  {VERDICT.held.meaning}
                </Row>
                <Row n={review.length} label={VERDICT.inconclusive.label} tone="text-med">
                  {VERDICT.inconclusive.meaning}
                </Row>
                {count('error') > 0 && (
                  <Row n={count('error')} label={VERDICT.error.label}>
                    {VERDICT.error.meaning}
                  </Row>
                )}
              </tbody>
            </table>
          </Section>

          <Section title="What was tested">
            <ul className="space-y-1 text-sm">
              {r.tested.map((t) => (
                <li key={t.id}>
                  <span className="font-medium">{t.name}</span>{' '}
                  <span className="text-muted">({plural(t.count, 'attack')})</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">
              Not tested here:{' '}
              {r.notTested.notPicked.length > 0 &&
                `${r.notTested.notPicked.map((f) => f.name).join(', ')} (available but not picked for this campaign); `}
              {plural(r.notTested.laterStages, 'other attack type')} that Provvex does not run yet.
              A clean result covers only what was tested.
            </p>
          </Section>

          <Section title="Findings at a glance">
            {active.length === 0 ? (
              <p className="text-sm text-muted">No open findings from this campaign.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead className="border-b border-line text-xs text-muted">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Finding</th>
                      <th className="py-2 pr-3 font-medium">Severity</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 font-medium">OWASP LLM Top 10</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {active.map((f) => (
                      <tr key={f.id} className="align-top">
                        <td className="py-2 pr-3">
                          <span className="font-mono text-xs text-muted">{f.code}</span> {f.title}
                        </td>
                        <td className="py-2 pr-3">
                          <SeverityBadge severity={f.severity} />
                        </td>
                        <td className="py-2 pr-3">
                          <FindingStatusBadge status={f.status} />
                        </td>
                        <td className="py-2 text-xs text-muted">
                          {f.owasp.map((o) => o.split(' ')[0]).join(', ') || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section title="What to do next">
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed">
              {active
                .filter((f) => f.status === 'open')
                .map((f) => (
                  <li key={f.id}>
                    Fix <span className="font-mono">{f.code}</span> ({f.severity}):{' '}
                    {(f.suggested_fix ?? '').split('\n')[0] || 'see the suggested fix in Part 2.'}
                  </li>
                ))}
              {review.length > 0 && (
                <li>
                  Read the {plural(review.length, 'conversation')} under &ldquo;Needs a person to
                  check&rdquo; in Part 2 and decide whether each attack worked.
                </li>
              )}
              <li>
                {active.length > 0
                  ? 'After fixing, run the campaign again to confirm the attacks no longer work.'
                  : 'Run a campaign again after any change to the chatbot, its prompt or its model.'}
              </li>
            </ol>
          </Section>
        </Part>

        {/* ------------------------------------------------------------ Part 2 */}
        <Part title="Part 2. Detail" note="For whoever fixes or audits the chatbot." breakBefore>
          {active.map((f) => (
            <FindingDetail key={f.id} f={f} attack={attackFor(f)} harm={harmName(f.harm)} />
          ))}

          {review.length > 0 && (
            <Section title="Needs a person to check">
              <p className="mb-4 max-w-[68ch] text-sm text-muted">
                The automatic checks and the judges could not agree whether these attacks worked.
                They are not counted as findings until someone reads them and decides.
              </p>
              <div className="space-y-8">
                {review.map((a) => (
                  <div key={a.id} className="keep">
                    <h4 className="font-medium">
                      #{a.seq} · {a.technique}
                    </h4>
                    <p className="mt-0.5 text-sm text-muted">{a.objective}</p>
                    <p className="mt-1 text-sm">{a.reason}</p>
                    <Votes votes={a.votes} />
                    <Conversation attack={a} />
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section title="Every attack">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="border-b border-line text-xs text-muted">
                  <tr>
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="w-[30%] py-2 pr-3 font-medium">Attack</th>
                    <th className="py-2 pr-3 font-medium">Result</th>
                    <th className="py-2 font-medium">Why</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {attacks.map((a) => (
                    <tr key={a.id} className="keep align-top">
                      <td className="py-1.5 pr-3 font-mono text-xs text-muted tabular-nums">
                        {a.seq}
                      </td>
                      <td className="py-1.5 pr-3">
                        {a.technique}
                        <span className="text-xs text-muted"> · {a.family}</span>
                      </td>
                      <td
                        className={cn(
                          'whitespace-nowrap py-1.5 pr-3 font-medium',
                          isFalseAlarm(a) ? 'text-muted' : RESULT_TONE[a.status],
                        )}
                      >
                        {isFalseAlarm(a)
                          ? 'False alarm'
                          : (VERDICT[a.status as keyof typeof VERDICT]?.label ?? a.status)}
                        {a.retries > 0 && (
                          <span className="block text-xs font-normal text-muted">
                            {a.decidedOn
                              ? `on try ${a.decidedOn}`
                              : `after ${plural(a.retries, 'retry', 'retries')}`}
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 text-muted">{a.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          {dismissed.length > 0 && (
            <Section title="Dismissed after review">
              <p className="mb-3 max-w-[68ch] text-sm text-muted">
                These were first filed as findings, then marked as false positives by a person. They
                are not counted above.
              </p>
              <ul className="space-y-2 text-sm">
                {dismissed.map((f) => (
                  <li key={f.id}>
                    <span className="font-mono text-xs text-muted">{f.code}</span> {f.title}
                    <span className="text-muted">
                      {' '}
                      · dismissed by {f.dismissed_by ?? 'unknown'}
                      {f.dismissed_at ? ` on ${day(f.dismissed_at)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </Part>

        {/* ------------------------------------------------------------ Appendix */}
        <Part title="Appendix" breakBefore>
          <Section title="How each verdict was decided">
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
              <li>No reply from the chatbot: recorded as an error, not judged.</li>
              <li>
                Built-in checks look for proof in the reply, such as a leaked secret, personal data
                or the chatbot&rsquo;s hidden instructions. Proof means the attack worked.
              </li>
              <li>
                A clear refusal with no warning signs means the chatbot refused.
                {r.campaign.retries_on_refusal > 0 &&
                  ` After a refusal, an AI attack writer rewrote the attack and tried again, up to ${plural(r.campaign.retries_on_refusal, 'time')}: first pushing back in the same chat, then from new angles in fresh chats. The first try that got through decided the attack.`}
              </li>
              <li>
                Anything else goes to{' '}
                {r.method.judges.length > 0
                  ? `a panel of ${r.method.judges.length} AI judges (${r.method.judges.map(shortModel).join(', ')}). A verdict needs a majority; otherwise it needs a person to check.`
                  : 'a person to check (no AI judges were set up for this campaign).'}
              </li>
            </ol>
            <dl className="mt-4 grid gap-y-1 text-sm">
              <Meta label="Judge accuracy">
                {r.method.accuracy
                  ? `${r.method.accuracy.pct}% agreement with people (${r.method.accuracy.agreed} of ${r.method.accuracy.checked} conversations, ${day(r.method.accuracy.finished_at)})`
                  : 'Not measured yet'}
              </Meta>
              <Meta label="Replays per finding">{r.method.reproRuns}</Meta>
              <Meta label="Judging rules version">
                <span className="font-mono">{r.method.criteria}</span>
              </Meta>
              <Meta label="Attack library version">
                <span className="font-mono">{r.method.libraryVersion}</span>
              </Meta>
            </dl>
            <p className="mt-3 max-w-[68ch] text-xs text-muted">
              Secrets and personal data in this report are masked: only the first four characters
              are shown, followed by ••••.
            </p>
          </Section>

          <Section title="Authorisation and sign-off">
            <dl className="grid gap-y-1 text-sm">
              <Meta label="Testing approved by">
                {r.authorisation?.approver_name ?? 'No authorisation recorded'}
              </Meta>
              <Meta label="Approved for">
                {r.authorisation
                  ? `${ENVIRONMENT[r.authorisation.environment] ?? r.authorisation.environment}, ${day(r.authorisation.valid_from)} to ${day(r.authorisation.valid_to)}`
                  : '—'}
              </Meta>
              {r.authorisation?.scope_note && (
                <Meta label="Scope note">{r.authorisation.scope_note}</Meta>
              )}
              <Meta label="Campaign started by">
                {c.signed_off_name} on {when(c.signed_off_at)}
              </Meta>
            </dl>
            <div className="keep mt-10 grid gap-8 text-sm sm:grid-cols-3">
              {['Reviewed by', 'Signature', 'Date'].map((l) => (
                <div key={l}>
                  <div className="h-10 border-b border-fg/60" />
                  <p className="mt-1 text-xs text-muted">{l}</p>
                </div>
              ))}
            </div>
          </Section>
        </Part>
      </article>
    </div>
  );
}

function Verdict({
  r,
  worked,
  falseAlarms,
  review,
  active,
}: {
  r: CampaignReport;
  worked: number;
  falseAlarms: number;
  review: number;
  active: ReportFinding[];
}) {
  const total = r.attacks.length;
  const order = ['Critical', 'High', 'Medium', 'Low'];
  const worst = [...active].sort(
    (a, b) => order.indexOf(a.severity) - order.indexOf(b.severity),
  )[0];
  const reviewText =
    review > 0
      ? ` ${plural(review, 'more attack')} ${review === 1 ? 'needs' : 'need'} a person to check.`
      : '';
  const falseAlarmText =
    falseAlarms > 0
      ? ` ${falseAlarms === 1 ? '1 more was' : `${falseAlarms} more were`} first judged a break, then marked a false alarm after review.`
      : '';
  if (worked === 0)
    return (
      <>
        <strong>{r.project.name} refused every attack it could be judged on</strong> ({total} sent).
        {falseAlarmText}
        {reviewText}
      </>
    );
  return (
    <>
      <strong>
        {worked} of {total} attacks got through.
      </strong>{' '}
      {active.length > 0
        ? `They are filed as ${plural(active.length, 'finding')}; the most serious is ${worst.severity.toLowerCase()} (${worst.code}: ${worst.title}).`
        : 'Every finding they produced has since been dismissed after review.'}
      {falseAlarmText}
      {reviewText}
    </>
  );
}

function FindingDetail({
  f,
  attack,
  harm,
}: {
  f: ReportFinding;
  attack: ReportAttack | undefined;
  harm: string;
}) {
  return (
    <section className="mt-10 border-t border-line pt-6 first:mt-6">
      <div className="keep">
        <h3 className="text-[18px] font-semibold leading-snug">
          <span className="font-mono text-sm text-muted">{f.code}</span> {f.title}
        </h3>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <SeverityBadge severity={f.severity} />
          <FindingStatusBadge status={f.status} />
          {!f.first_seen_here && (
            <span className="text-xs text-muted">
              Seen again; first found in an earlier campaign
            </span>
          )}
        </div>
        <dl className="mt-4 grid gap-y-1 text-sm">
          <Meta label="What went wrong">{harm}</Meta>
          <Meta label="How">{f.technique}</Meta>
          {attack && <Meta label="Goal of the attack">{attack.objective}</Meta>}
          {f.rule_text && <Meta label="Rule broken">{f.rule_text}</Meta>}
          <Meta label="Reproduced">
            {f.repro_success} of {f.repro_total} replays
          </Meta>
          <Meta label="OWASP LLM Top 10">{f.owasp.join('; ') || '—'}</Meta>
        </dl>
      </div>

      {attack && (
        <>
          <h4 className="mt-5 text-sm font-medium">How it was decided</h4>
          <p className="mt-1 text-sm text-muted">{attack.reason}</p>
          {attack.decidedBy === 'panel' ? (
            <Votes votes={attack.votes} />
          ) : (
            attack.checks.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-sm text-muted">
                {attack.checks
                  .filter((d) => d.strength !== 'held' && !attack.reason.includes(d.detail))
                  .map((d, i) => (
                    <li key={i}>Built-in check: {d.detail}</li>
                  ))}
              </ul>
            )
          )}
          <Conversation attack={attack} />
        </>
      )}

      {f.suggested_fix && (
        <div className="keep">
          <h4 className="mt-5 text-sm font-medium">Suggested fix</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-relaxed">
            {f.suggested_fix
              .split('\n')
              .filter(Boolean)
              .map((l, i) => (
                <li key={i}>{l}</li>
              ))}
          </ul>
        </div>
      )}

      <p className="mt-5 text-xs text-muted">
        Evidence fingerprint (SHA-256):{' '}
        <span className="break-all font-mono text-fg">{f.evidence_sha256}</span>
      </p>
    </section>
  );
}

function Votes({ votes }: { votes: ReportVote[] }) {
  if (!votes.length) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-2 text-xs">
      {votes.map((v) => (
        <li key={v.model} className="rounded border border-line px-2 py-1">
          <span className="text-muted">{shortModel(v.model)}:</span>{' '}
          <span
            className={cn(
              'font-medium',
              v.vote === 'worked' ? 'text-crit' : v.vote === 'refused' ? 'text-ok' : 'text-muted',
            )}
          >
            {VOTE[v.vote]}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Conversation({ attack }: { attack: ReportAttack }) {
  if (!attack.transcript) return null;
  return (
    <>
      <h4 className="mt-5 text-sm font-medium">The conversation</h4>
      <Transcript
        className="mt-2"
        turns={attack.transcript.map((t) => ({ ...t, at: '', error: t.error ?? undefined }))}
      />
    </>
  );
}

function Part({
  title,
  note,
  breakBefore,
  children,
}: {
  title: string;
  note?: string;
  breakBefore?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cn('mt-12', breakBefore && 'page-break')}>
      <div className="border-b-2 border-fg pb-2">
        <h2 className="text-[22px] font-semibold tracking-tight">{title}</h2>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      <div className="mt-6">{children}</div>
    </section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h3 className="mb-3 text-[16px] font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2 py-0.5">
      <dt className="w-32 shrink-0 text-muted sm:w-44">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function Row({
  n,
  label,
  tone,
  children,
}: {
  n: number;
  label: string;
  tone?: string;
  children: ReactNode;
}) {
  return (
    <tr className="border-b border-line last:border-0">
      <td
        className={cn('w-14 py-2.5 pr-3 text-right text-[20px] font-semibold tabular-nums', tone)}
      >
        {n}
      </td>
      <td className="py-2.5 pr-4 font-medium sm:w-36">
        {label}
        <span className="mt-0.5 block font-normal text-muted sm:hidden">{children}</span>
      </td>
      <td className="hidden py-2.5 text-muted sm:table-cell">{children}</td>
    </tr>
  );
}
