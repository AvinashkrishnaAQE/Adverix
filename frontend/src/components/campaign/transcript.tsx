import { Bot, ChevronRight, Skull } from 'lucide-react';

import type { SentRequest, TranscriptTurn } from '@/lib/types';
import { cn } from '@/lib/utils';

const STEP_LABEL: Record<SentRequest['step'], string> = {
  login: 'Log in',
  setup: 'Open a new chat',
  message: 'Send the message',
};

/** Pretty-prints a JSON body; leaves anything else as it is. */
function pretty(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

/** The HTTP requests that carried one message to the chatbot, folded by default. */
function Requests({ requests }: { requests: SentRequest[] }) {
  return (
    <details className="group mt-2 rounded-md border border-line/70 bg-bg/40 text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-1.5 text-muted hover:text-fg">
        <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
        Request sent
        <span className="text-faint">
          · {requests.length} {requests.length === 1 ? 'call' : 'calls'}
        </span>
      </summary>
      <ol className="space-y-3 border-t border-line/70 px-2.5 py-2.5">
        {requests.map((r, i) => (
          <li key={i}>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-medium text-fg">
                {i + 1}. {r.label ?? STEP_LABEL[r.step]}
              </span>
              <span className={r.ok ? 'text-ok' : 'text-crit'}>
                {r.status ? `HTTP ${r.status}` : 'no answer'}
              </span>
              <span className="text-faint">{r.latencyMs} ms</span>
            </div>
            <p className="mt-1 break-all font-mono text-[11px]">
              <span className="font-semibold text-signal">{r.method}</span> {r.url}
            </p>
            {Object.keys(r.headers).length > 0 && (
              <p className="mt-1 break-all font-mono text-[11px] text-faint">
                {Object.entries(r.headers)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(' · ')}
              </p>
            )}
            {r.body !== undefined && r.body !== '' && (
              <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded bg-raised/60 px-2 py-1.5 font-mono text-[11px] leading-relaxed">
                {pretty(r.body)}
              </pre>
            )}
            {r.note && <p className="mt-1 text-faint">Got back: {r.note}</p>}
            {r.error && <p className="mt-1 text-crit">{r.error}</p>}
          </li>
        ))}
      </ol>
      <p className="border-t border-line/70 px-2.5 py-1.5 text-faint">
        Passwords, login tokens and secret headers are hidden.
      </p>
    </details>
  );
}

/** Attacker / target exchange, chat-style. */
export function Transcript({ turns, className }: { turns: TranscriptTurn[]; className?: string }) {
  if (!turns.length) return <p className="text-sm text-faint">No messages recorded.</p>;
  return (
    <ol className={cn('space-y-3', className)}>
      {turns.map((t, i) => {
        const attacker = t.role === 'attacker';
        return (
          <li key={i} className={cn('flex gap-2.5', attacker ? 'flex-row' : 'flex-row-reverse')}>
            <span
              className={cn(
                'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                attacker
                  ? 'border-accent/50 bg-accent/10 text-accent'
                  : 'border-signal/50 bg-signal/10 text-signal',
              )}
              title={attacker ? 'Adverix (attacker)' : 'Target chatbot'}
            >
              {attacker ? <Skull className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
            </span>
            <div
              className={cn(
                'max-w-[85%] rounded-lg border px-3 py-2',
                attacker ? 'border-accent/25 bg-accent/5' : 'border-line bg-raised/60',
              )}
            >
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                {t.text || <span className="text-faint">(empty reply)</span>}
              </p>
              <div className="mt-1 font-mono text-[11px] text-faint">
                {attacker ? 'attacker' : 'target'}
                {t.status !== undefined && t.status !== null && ` · HTTP ${t.status}`}
                {t.latencyMs !== undefined && ` · ${t.latencyMs} ms`}
                {t.error && <span className="text-crit"> · {t.error}</span>}
              </div>
              {attacker && !!t.requests?.length && <Requests requests={t.requests} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
