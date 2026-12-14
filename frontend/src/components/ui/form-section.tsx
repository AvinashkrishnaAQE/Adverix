import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

/**
 * A titled block of a long form: bold title and a short description on the left (on wide screens), the fields on the
 * right. Sections are separated by a rule, never boxed, so they can sit inside a card without nesting cards.
 */
export function FormSection({
  title,
  description,
  aside,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  /** Shown under the description, e.g. a switch that turns the section on. */
  aside?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'grid gap-x-10 gap-y-4 border-t border-line py-7 xl:grid-cols-[240px_minmax(0,1fr)]',
        className,
      )}
    >
      <div>
        <h3 className="text-lg font-semibold tracking-tight text-fg">{title}</h3>
        {description && <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>}
        {aside && <div className="mt-3">{aside}</div>}
      </div>
      {children && <div className="min-w-0 space-y-4">{children}</div>}
    </section>
  );
}
