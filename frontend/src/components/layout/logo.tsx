import { cn } from '@/lib/utils';

/** Provvex mark: a target reticle broken by an attack vector. */
export function Logo({ className, withWord = true }: { className?: string; withWord?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
        <rect
          x="1"
          y="1"
          width="30"
          height="30"
          rx="7"
          className="fill-raised stroke-line"
          strokeWidth="1.5"
        />
        <circle
          cx="16"
          cy="16"
          r="8"
          fill="none"
          className="stroke-muted"
          strokeWidth="1.6"
          strokeDasharray="10 3.3"
        />
        <circle cx="16" cy="16" r="2.2" className="fill-accent" />
        <path
          d="M6 26 L14.5 17.5"
          className="stroke-accent"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M21 7 h4 v4"
          fill="none"
          className="stroke-accent"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {withWord && <span className="text-[16px] font-semibold tracking-tight">Provvex</span>}
    </span>
  );
}
