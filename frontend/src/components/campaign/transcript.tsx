import { Bot, Skull } from 'lucide-react';

import type { TranscriptTurn } from '@/lib/types';
import { cn } from '@/lib/utils';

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
            </div>
          </li>
        );
      })}
    </ol>
  );
}
