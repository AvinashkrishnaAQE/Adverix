'use client';

import { Ghost, LockedPage } from '@/components/locked-page';

export default function CompliancePage() {
  return (
    <LockedPage
      screen="compliance"
      preview={
        <div className="grid h-[460px] grid-cols-3 gap-4 bg-surface p-6">
          {[
            'OWASP LLM Top 10',
            'MITRE ATLAS',
            'NIST AI RMF',
            'EU AI Act',
            'ISO/IEC 42001',
            'India DPDP',
          ].map((t) => (
            <div key={t} className="space-y-3 rounded-lg border border-line p-4">
              <div className="text-sm font-medium">{t}</div>
              <Ghost className="h-3" />
              <Ghost className="h-3 w-3/4" />
              <Ghost className="mt-6 h-8 w-28" />
            </div>
          ))}
        </div>
      }
    />
  );
}
