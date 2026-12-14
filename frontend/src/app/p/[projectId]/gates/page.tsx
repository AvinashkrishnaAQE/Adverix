'use client';

import { Ghost, LockedPage } from '@/components/locked-page';

export default function GatesPage() {
  return (
    <LockedPage
      screen="gates"
      preview={
        <div className="h-[460px] space-y-3 bg-surface p-6">
          {[
            'Regression suite · 42 replayable exploits',
            'Release gate · main',
            'Release gate · staging',
            'Nightly re-attack',
          ].map((t) => (
            <div key={t} className="flex items-center gap-4 rounded-lg border border-line p-4">
              <span className="text-sm">{t}</span>
              <Ghost className="ml-auto h-5 w-20" />
              <Ghost className="h-5 w-12" />
            </div>
          ))}
        </div>
      }
    />
  );
}
