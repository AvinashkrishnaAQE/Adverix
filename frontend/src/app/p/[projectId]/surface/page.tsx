'use client';

import { Ghost, LockedPage } from '@/components/locked-page';

const NODES = [
  ['Chat UI', 'left-[6%] top-[38%]'],
  ['REST API', 'left-[28%] top-[20%]'],
  ['LLM', 'left-[50%] top-[40%]'],
  ['Vector DB', 'left-[72%] top-[14%]'],
  ['Orders tool', 'left-[74%] top-[58%]'],
  ['MCP server', 'left-[48%] top-[74%]'],
];

export default function SurfacePage() {
  return (
    <LockedPage
      screen="surface"
      preview={
        <div className="relative h-[460px] bg-surface p-6">
          {NODES.map(([label, pos]) => (
            <div
              key={label}
              className={`absolute ${pos} rounded-lg border border-line bg-raised px-4 py-3 text-sm`}
            >
              {label}
            </div>
          ))}
          <Ghost className="absolute bottom-6 right-6 h-24 w-64" />
        </div>
      }
    />
  );
}
