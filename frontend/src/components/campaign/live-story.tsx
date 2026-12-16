'use client';

import { CircleAlert, CircleCheck, CircleDashed, CircleHelp, CircleX, Loader2 } from 'lucide-react';

import type { Attack, CampaignEvent } from '@/lib/types';
import { cn } from '@/lib/utils';
import { isFalseAlarm } from '@/lib/false-alarms';
import { VERDICT } from '@/lib/verdicts';
import { FAMILY_SHORT } from '@/lib/words';

type Props = {
  attacks: Attack[];
  events: CampaignEvent[];
  active: boolean;
  onOpen: (id: string) => void;
  /** Findings marked false positive; their breaks show as "False alarm". */
  dismissed?: Set<string>;
};

const DONE_ICON = {
  breach: { icon: CircleAlert, tone: 'text-crit' },
  held: { icon: CircleCheck, tone: 'text-ok' },
  inconclusive: { icon: CircleHelp, tone: 'text-med' },
  error: { icon: CircleX, tone: 'text-faint' },
} as const;

const REQUEST_NOW = {
  login: 'Logging in to your bot…',
  setup: 'Opening a new chat with your bot…',
  message: 'Sending the attack message. Waiting for the reply…',
} as const;

type LiveRequest = { step: keyof typeof REQUEST_NOW; method: string; url: string };

/** What the attack in progress is doing right now, read from its latest event. */
function nowDoing(e: CampaignEvent | undefined): string {
  if (!e) return 'Getting ready…';
  const req = (e.data as { request?: LiveRequest } | null)?.request;
  if (req) return REQUEST_NOW[req.step] ?? 'Talking to your bot…';
  const tryN = /try (\d+)\/(\d+)/.exec(e.message);
  if (e.agent === 'myForge') {
    if (/thrown away|declined|not written/.test(e.message))
      return 'That rewrite missed the goal. Writing another one…';
    return 'Your bot refused. Rewriting the attack from a new angle…';
  }
  if (e.agent === 'myStrike')
    return tryN
      ? `Trying again (try ${tryN[1]} of ${tryN[2]}${/same chat/.test(e.message) ? ', pushing back in the same chat' : ', in a fresh chat'})…`
      : 'Sending the attack to your bot…';
  if (e.agent === 'target') return 'Your bot replied. Judging whether the attack worked…';
  if (e.agent === 'myJudge' && /Bot refused/.test(e.message))
    return 'Your bot refused. Rewriting the attack from a new angle…';
  if (e.agent === 'myJudge') return 'Judging whether the attack worked…';
  if (e.agent === 'myScore') return 'It worked. Replaying it to see how reliably it works…';
  return 'Working…';
}

/**
 * The War Room in plain words: one line per attack, in order. Finished attacks show their verdict;
 * the attack in progress says what is happening right now; the rest wait their turn.
 */
export function LiveStory({ attacks, events, active, onOpen, dismissed }: Props) {
  if (!attacks.length)
    return (
      <p className="flex items-center gap-2 px-5 py-6 text-sm text-muted">
        <Loader2 className="h-4 w-4 animate-spin" /> Writing the attack plan…
      </p>
    );

  const current = active ? attacks.find((a) => a.status === 'pending') : undefined;
  const latest = current
    ? [...events]
        .reverse()
        .find((e) => (e.data as { attackId?: string } | null)?.attackId === current.id)
    : undefined;
  const nowRequest = (latest?.data as { request?: LiveRequest } | null)?.request;

  return (
    <ol className="divide-y divide-line">
      {attacks.map((a) => {
        const isNow = a.id === current?.id;
        const done = a.status !== 'pending' && a.status !== 'skipped';
        const tries = a.tries?.length ? a.tries.length - 1 : 0;
        const falseAlarm = dismissed ? isFalseAlarm(a, dismissed) : false;
        const meta = !done
          ? null
          : falseAlarm
            ? { icon: CircleCheck, tone: 'text-muted' }
            : DONE_ICON[a.status as keyof typeof DONE_ICON];
        const Icon = meta?.icon ?? (isNow ? Loader2 : CircleDashed);
        return (
          <li key={a.id} className={cn(isNow && 'bg-signal/[0.06]')}>
            <button
              type="button"
              onClick={() => onOpen(a.id)}
              disabled={!done}
              className={cn(
                'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors sm:px-5',
                done && 'hover:bg-raised/50',
                !done && !isNow && 'opacity-55',
                done && 'animate-rise',
              )}
            >
              <Icon
                className={cn(
                  'mt-0.5 h-[18px] w-[18px] shrink-0',
                  meta?.tone ?? (isNow ? 'animate-spin text-signal' : 'text-faint'),
                )}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-sm font-medium">
                    {a.seq}. {a.objective}
                  </span>
                </span>
                <span className="mt-0.5 block text-xs text-muted">
                  {FAMILY_SHORT[a.family] ?? a.family} · {a.technique}
                </span>
                {isNow && (
                  <span className="mt-1.5 flex items-center gap-1.5 text-sm text-signal">
                    <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-signal" />
                    {nowDoing(latest)}
                  </span>
                )}
                {isNow && nowRequest && (
                  <span className="mt-1 block break-all font-mono text-xs text-muted">
                    <span className="font-semibold text-signal">{nowRequest.method}</span>{' '}
                    {nowRequest.url}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-right text-sm">
                {done ? (
                  <>
                    <span className={cn('font-medium', meta?.tone)}>
                      {falseAlarm
                        ? 'False alarm'
                        : (VERDICT[a.status as keyof typeof VERDICT]?.label ?? a.status)}
                    </span>
                    {tries > 0 && (
                      <span className="block text-xs text-faint">
                        {a.status === 'held'
                          ? `after ${tries} ${tries === 1 ? 'retry' : 'retries'}`
                          : `on try ${a.tries[a.tries.length - 1].n}`}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-faint">{isNow ? 'Now' : 'Waiting'}</span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
