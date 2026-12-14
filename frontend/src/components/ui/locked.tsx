import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';

import { PageHeader } from './card';

/** Full-page placeholder for a screen that belongs to a later roadmap stage. */
export function LockedScreen({
  title,
  stageName,
  description,
  preview,
}: {
  title: string;
  stageName: string;
  description?: string;
  preview?: ReactNode;
}) {
  return (
    <div>
      <PageHeader eyebrow={`Arrives in ${stageName}`} title={title} description={description} />
      <div className="relative overflow-hidden rounded-lg border border-line">
        <div className="pointer-events-none select-none opacity-40 blur-[1.5px]" aria-hidden>
          {preview}
        </div>
        <div className="absolute inset-0 flex items-center justify-center bg-bg/40">
          <div className="max-w-sm rounded-lg border border-line bg-surface px-6 py-5 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-raised">
              <Lock className="h-4 w-4 text-muted" />
            </div>
            <p className="text-sm font-semibold">Not in this build</p>
            <p className="mt-1 text-sm text-muted">
              {title} is planned for <span className="font-medium text-fg">{stageName}</span>. MVP-1 covers LLM chatbots attacked over
              their REST API.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
