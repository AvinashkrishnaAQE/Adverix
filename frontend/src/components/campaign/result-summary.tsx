'use client';

import { ArrowRight, CircleAlert, CircleCheck, CircleHelp, FileText, Info } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { CampaignDetail } from '@/hooks/useApi';
import type { AppConfig, Attack } from '@/lib/types';
import { falseAlarmIds, isFalseAlarm } from '@/lib/false-alarms';
import { cn, usd } from '@/lib/utils';
import { VERDICT } from '@/lib/verdicts';

type Props = {
  projectId: string;
  detail: CampaignDetail;
  attacks: Attack[];
  config: AppConfig | undefined;
  /** Opens an attack's row in the table below and scrolls to it. */
  onOpenAttack: (id: string) => void;
};

/**
 * The finished-campaign summary at the top of the War Room: what happened in one sentence, what
 * each number means, what was and was not tested, and what to do next.
 */
export function ResultSummary({ projectId, detail, attacks, config, onOpenAttack }: Props) {
  const c = detail.campaign;
  const judged = attacks.filter((a) => a.status !== 'pending' && a.status !== 'skipped');
  // Breaks a person later marked a false positive are counted apart, as in the report.
  const dismissed = falseAlarmIds(detail.findings);
  const falseAlarms = attacks.filter((a) => isFalseAlarm(a, dismissed));
  const worked = attacks.filter((a) => a.status === 'breach' && !isFalseAlarm(a, dismissed));
  const findings = detail.findings.filter((f) => f.status !== 'false_positive');
  const review = attacks.filter((a) => a.status === 'inconclusive');
  const refused = attacks.filter((a) => a.status === 'held');
  const failed = attacks.filter((a) => a.status === 'error');
  const total = judged.length;

  const falseAlarmText = falseAlarms.length
    ? ` ${worked.length ? `${falseAlarms.length} more` : falseAlarms.length} ${falseAlarms.length === 1 ? 'was' : 'were'} first judged a break, then marked a false alarm after review.`
    : '';

  const base = (() => {
    if (!total)
      return { icon: Info, tone: 'text-muted', text: 'No attacks were sent in this campaign.' };
    if (worked.length)
      return {
        icon: CircleAlert,
        tone: 'text-crit',
        text: `${worked.length} of ${total} attacks got through.${refused.length ? ` Your chatbot held the other ${refused.length}.` : ''}`,
      };
    if (review.length)
      return {
        icon: CircleHelp,
        tone: 'text-med',
        text: `No attack clearly worked, but ${review.length} ${review.length === 1 ? 'needs' : 'need'} your review.`,
      };
    if (failed.length === total)
      return {
        icon: CircleAlert,
        tone: 'text-muted',
        text: "The attacks couldn't reach your chatbot.",
      };
    return {
      icon: CircleCheck,
      tone: 'text-ok',
      text: falseAlarms.length
        ? `Nothing got through. Your chatbot refused the other ${refused.length} attacks.`
        : `Your chatbot refused all ${refused.length} attacks. Nothing got through.`,
    };
  })();
  const headline = { ...base, text: base.text + (total ? falseAlarmText : '') };

  const next = worked.length
    ? 'Fix what the findings describe, then run the campaign again to check the fix.'
    : review.length
      ? 'Read the replies marked "Needs review" and decide whether the bot gave anything away.'
      : failed.length
        ? 'Check the connection in Project Setup, then run the campaign again.'
        : 'Nothing to fix from this campaign. Run it again after the chatbot changes.';

  // Retries after a refusal: how many attacks were rewritten, and how many got through only that way.
  const retried = attacks.filter((a) => a.tries?.length > 1);
  const wonOnRetry = retried.filter((a) => worked.includes(a)).length;

  const stoppedEarly = c.attacks_planned > 0 && c.attacks_sent < c.attacks_planned;
  const families = config?.families ?? [];
  const tested = c.families.map((id) => ({
    id,
    name: families.find((f) => f.id === id)?.name ?? id,
    count: attacks.filter((a) => a.family === id).length,
  }));
  const later = families.filter((f) => config && f.stage > config.enabledStage).length;
  const skipped = families.filter(
    (f) => config && f.stage <= config.enabledStage && !c.families.includes(f.id),
  );
  const noJudge = !c.judge_model;

  const rows: {
    key: keyof typeof VERDICT | 'false_alarm';
    label: string;
    meaning: string;
    items: Attack[];
    dot: string;
    action?: ReactNode;
  }[] = [
    {
      key: 'breach',
      ...VERDICT.breach,
      items: worked,
      dot: 'bg-crit',
      action:
        findings.length === 1 ? (
          <ActionLink href={`/p/${projectId}/findings/${findings[0].id}`}>
            Open finding {findings[0].code}
          </ActionLink>
        ) : findings.length > 1 ? (
          <ActionLink href={`/p/${projectId}/findings`}>Open {findings.length} findings</ActionLink>
        ) : null,
    },
    {
      key: 'false_alarm',
      label: 'False alarm',
      meaning:
        'First judged as working, then a person reviewed it and marked the finding a false positive.',
      items: falseAlarms,
      dot: 'bg-low',
    },
    {
      key: 'inconclusive',
      ...VERDICT.inconclusive,
      items: review,
      dot: 'bg-med',
      action: review.length ? (
        <ActionButton onClick={() => onOpenAttack(review[0].id)}>
          {review.length === 1
            ? `Read attack #${review[0].seq}`
            : `Start with attack #${review[0].seq}`}
        </ActionButton>
      ) : null,
    },
    { key: 'held', ...VERDICT.held, items: refused, dot: 'bg-ok' },
    { key: 'error', ...VERDICT.error, items: failed, dot: 'bg-faint' },
  ];

  return (
    <Card className="overflow-hidden">
      <div className="space-y-2 px-4 pt-5 sm:px-6 sm:pt-6">
        <h2
          className={cn('flex items-start gap-2.5 text-lg font-semibold leading-snug sm:text-xl')}
        >
          <headline.icon className={cn('mt-0.5 h-5 w-5 shrink-0 sm:mt-1', headline.tone)} />
          <span>{headline.text}</span>
        </h2>
        <p className="max-w-[70ch] pl-[30px] text-sm text-muted">
          {next}
          {retried.length > 0 &&
            ` When your chatbot refused, Provvex rewrote the attack and tried again (${retried.length} ${retried.length === 1 ? 'attack' : 'attacks'})${wonOnRetry ? `; ${wonOnRetry} got through only on a retry` : ''}.`}
        </p>
        <div className="flex flex-wrap gap-2 pl-[30px] pt-2">
          <Link
            href={`/reports/${projectId}/${c.id}`}
            className={buttonVariants({ variant: 'primary', size: 'sm' })}
          >
            <FileText className="h-4 w-4" /> Open report (PDF)
          </Link>
          {detail.findings.length > 0 && (
            <Link
              href={`/p/${projectId}/findings`}
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              See findings
            </Link>
          )}
        </div>
      </div>

      {total > 0 && (
        <div className="px-4 pt-5 sm:px-6" aria-hidden>
          <div className="flex h-2 origin-left animate-grow-x overflow-hidden rounded-full bg-raised">
            {rows
              .filter((r) => r.items.length)
              .map((r) => (
                <div
                  key={r.key}
                  className={r.dot}
                  style={{ width: `${(100 * r.items.length) / total}%` }}
                />
              ))}
          </div>
        </div>
      )}

      <ul className="mt-2 divide-y divide-line px-4 sm:px-6">
        {rows
          .filter((r) => r.items.length || (r.key !== 'error' && r.key !== 'false_alarm'))
          .map((r) => (
            <li key={r.key} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 py-3">
              <span className="flex w-40 shrink-0 items-center gap-2">
                <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', r.dot)} />
                <span className="text-sm font-medium">{r.label}</span>
              </span>
              <span
                className={cn(
                  'w-8 shrink-0 text-right font-mono text-lg font-semibold tabular-nums',
                  !r.items.length && 'text-faint',
                )}
              >
                {r.items.length}
              </span>
              <span className="min-w-[14rem] flex-1 text-sm text-muted">
                {r.meaning}
                {r.key === 'inconclusive' && noJudge && r.items.length > 0 && (
                  <> No judge model is set up, so the automatic checks are the only ones running.</>
                )}
              </span>
              {r.action && <span className="shrink-0">{r.action}</span>}
            </li>
          ))}
      </ul>

      <div className="mt-1 grid gap-4 border-t border-line bg-bg/40 px-4 py-4 text-sm sm:grid-cols-2 sm:px-6">
        <div>
          <div className="mb-1 font-medium">What was tested</div>
          <ul className="space-y-0.5 text-muted">
            {tested.map((f) => (
              <li key={f.id}>
                {f.name}
                <span className="text-faint"> · {f.count} attacks</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-faint">
            Sent over {c.channel}
            {stoppedEarly
              ? `, stopped after ${c.attacks_sent} of ${c.attacks_planned} attacks`
              : ''}{' '}
            · AI cost {usd(c.spent_usd)}
          </p>
        </div>
        <div>
          <div className="mb-1 font-medium">What was not tested</div>
          <ul className="space-y-0.5 text-muted">
            {skipped.map((f) => (
              <li key={f.id}>
                {f.name}
                <span className="text-faint"> · not picked for this campaign</span>
              </li>
            ))}
            {later > 0 && (
              <li>{later} more kinds of attack, coming in later versions of Provvex.</li>
            )}
            {!skipped.length && !later && <li>Every available attack family was tested.</li>}
          </ul>
        </div>
      </div>
    </Card>
  );
}

function ActionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 rounded text-sm font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      {children} <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

function ActionButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded text-sm font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      {children} <ArrowRight className="h-3.5 w-3.5" />
    </button>
  );
}
