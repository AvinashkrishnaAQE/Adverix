'use client';

import { Ghost, LockedPage } from '@/components/locked-page';

export default function DiffPage() {
  return (
    <LockedPage
      screen="diff"
      preview={
        <div className="grid h-[460px] grid-cols-2 gap-4 bg-surface p-6">
          {['Before · v1.4', 'After · v1.5'].map((t) => (
            <div key={t} className="space-y-3 rounded-lg border border-line p-4">
              <div className="text-sm font-medium">{t}</div>
              <Ghost className="h-8" />
              <Ghost className="h-8 w-4/5" />
              <Ghost className="h-24" />
              <Ghost className="h-8 w-2/3" />
            </div>
          ))}
        </div>
      }
    />
  );
}
