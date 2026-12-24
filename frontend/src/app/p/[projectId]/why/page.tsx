'use client';

import { Lock } from 'lucide-react';

import { FamilyChip } from '@/components/ui/badges';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { WhySkeleton } from '@/components/ui/skeleton';
import { useConfig } from '@/hooks/useApi';
import { cn } from '@/lib/utils';

const LOOP = [
  ['Plan', 'myMarshal checks authorisation and budget, then builds a task graph.'],
  ['Forge', 'myForge picks library seeds, turns business rules into goals and writes variations.'],
  [
    'Strike',
    'myStrike delivers each attack through the REST connector, rate-limited, with a kill switch.',
  ],
  [
    'Judge',
    'myJudge runs deterministic detectors first, then the LLM judge for what they cannot decide.',
  ],
  ['Reproduce', 'Every break is replayed to measure how reliably it works.'],
  [
    'Score & file',
    'myScore sets severity; myTrace seals a hashed evidence bundle and files the finding.',
  ],
];

export default function WhyPage() {
  const { data: config } = useConfig();
  if (!config) return <WhySkeleton />;
  const on = (stage: number) => stage <= config.enabledStage;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Why Provvex"
        title="Continuous red-teaming for AI systems"
        description="LLM apps fail in ways ordinary tests don't catch: a sentence in a message can override the instructions, leak the system prompt or make the bot promise what the business never would. Provvex attacks the system the way an adversary would, judges every reply and keeps the evidence."
      />

      <Card>
        <CardHeader title="One campaign, end to end" />
        <CardBody>
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LOOP.map(([t, d], i) => (
              <li key={t} className="rounded-md border border-line p-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <span className="font-mono text-accent">{String(i + 1).padStart(2, '0')}</span>{' '}
                  {t}
                </div>
                <p className="mt-1 text-xs text-muted">{d}</p>
              </li>
            ))}
          </ol>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Roadmap"
          description={`This build has everything up to ${config.stages[config.enabledStage]} switched on.`}
        />
        <CardBody className="space-y-5">
          {config.stages.map((stage, i) => {
            const items = [
              ...config.families.filter((f) => f.stage === i).map((f) => `${f.id} ${f.name}`),
              ...config.channels.filter((c) => c.stage === i).map((c) => `${c.label} channel`),
              ...config.targetTypes.filter((t) => t.stage === i).map((t) => t.label),
              ...config.screens.filter((s) => s.stage === i && i > 0).map((s) => s.label),
              ...config.agents
                .filter((a) => a.stage === i)
                .map((a) => `${a.key} (${a.label.toLowerCase()})`),
            ];
            return (
              <div key={stage} className="flex gap-4">
                <div className="w-24 shrink-0">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs',
                      on(i) ? 'border-accent bg-accent/10 text-accent' : 'border-line text-faint',
                    )}
                  >
                    {!on(i) && <Lock className="h-3 w-3" />}
                    {stage}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {items.length ? (
                    items.map((x) => (
                      <span
                        key={x}
                        className={cn(
                          'rounded border px-2 py-0.5 text-xs',
                          on(i) ? 'border-line text-fg' : 'border-line/60 text-faint',
                        )}
                      >
                        {x}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-faint">—</span>
                  )}
                </div>
              </div>
            );
          })}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Attack families" description={config.frameworkNote} />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-faint">
              <tr className="border-b border-line">
                <th className="px-4 py-2 font-medium sm:px-5">Family</th>
                <th className="hidden px-2 py-2 font-medium sm:table-cell">Techniques</th>
                <th className="hidden px-2 py-2 font-medium md:table-cell">OWASP</th>
                <th className="px-2 py-2 font-medium">Gate</th>
                <th className="px-4 py-2 font-medium sm:px-5">Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {config.families.map((f) => (
                <tr key={f.id} className={cn(!on(f.stage) && 'text-faint')}>
                  <td className="px-4 py-2.5 sm:px-5">
                    <span className="flex items-start gap-2 sm:items-center">
                      <FamilyChip id={f.id} /> {f.name}
                    </span>
                    <span className="mt-1 block text-xs text-muted sm:hidden">{f.techniques}</span>
                  </td>
                  <td className="hidden max-w-[320px] px-2 py-2.5 text-xs text-muted sm:table-cell">
                    {f.techniques}
                  </td>
                  <td className="hidden px-2 py-2.5 font-mono text-[12px] text-muted md:table-cell">
                    {f.frameworks.owasp.map((o) => o.split(' ')[0]).join(', ')}
                  </td>
                  <td className="px-2 py-2.5 font-mono text-xs">≤{f.thresholdPct}%</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs sm:px-5">
                    {config.stages[f.stage]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
