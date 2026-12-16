'use client';

import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';

import { buttonVariants } from './button';

/**
 * A button someone isn't allowed to use. Instead of a silent grey button it shows a lock, says
 * why on hover, and says it again when tapped, so touch users get the reason too.
 */
export function LockedButton({
  reason,
  children,
  size = 'md',
  className,
}: {
  reason: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-disabled="true"
      title={reason}
      onClick={() => toast(reason, { id: reason })}
      className={cn(
        buttonVariants({ variant: 'secondary', size }),
        'cursor-not-allowed text-muted opacity-70 hover:border-line',
        className,
      )}
    >
      <Lock className="h-3.5 w-3.5" aria-hidden />
      {children}
      <span className="sr-only">. Locked: {reason}</span>
    </button>
  );
}

/** One quiet line that explains why the controls on a page are locked. */
export function LockedNote({ reason, className }: { reason: string; className?: string }) {
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-md border border-line bg-raised/50 px-3 py-2 text-sm text-muted',
        className,
      )}
    >
      <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>{reason}</span>
    </p>
  );
}
