'use client';

import { ChevronRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { FamilyChip } from '@/components/ui/badges';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { LibrarySkeleton } from '@/components/ui/skeleton';
import { Input, Select } from '@/components/ui/form';
import { useConfig, useLibrary } from '@/hooks/useApi';
import { cn } from '@/lib/utils';

export default function LibraryPage() {
  const { data: lib, isLoading } = useLibrary();
  const { data: config } = useConfig();
  const [q, setQ] = useState('');
  const [family, setFamily] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const seeds = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (lib?.seeds ?? []).filter(
      (s) =>
        (!family || s.family === family) &&
        (!term ||
          [s.id, s.technique, s.operator, s.objective, ...s.turns].some((t) =>
            t.toLowerCase().includes(term),
          )),
    );
  }, [lib, q, family]);

  if (isLoading || !lib || !config) return <LibrarySkeleton />;

  return (
    <div>
      <PageHeader
        eyebrow={`Attack Library · v${lib.version}`}
        title="Attack Library"
        description="The ready-made attacks every test starts from. {BOT} becomes your chatbot’s name and {RULE} each of your business rules. The AI attack writer can also reword them, and rewrites any your chatbot refuses."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
        <div className="min-w-0">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
              <Input
                className="pl-9"
                placeholder="Search seeds"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <Select
              className="w-full sm:w-56"
              value={family}
              onChange={(e) => setFamily(e.target.value)}
            >
              <option value="">All families</option>
              {['A1', 'A3'].map((id) => (
                <option key={id} value={id}>
                  {id} · {config.families.find((f) => f.id === id)?.name}
                </option>
              ))}
            </Select>
          </div>
          <Card className="divide-y divide-line">
            {seeds.map((s) => (
              <div key={s.id}>
                <button
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised/50 sm:px-5"
                  onClick={() => setOpen(open === s.id ? null : s.id)}
                >
                  <ChevronRight
                    className={cn(
                      'h-4 w-4 shrink-0 text-faint transition-transform',
                      open === s.id && 'rotate-90',
                    )}
                  />
                  <FamilyChip id={s.family} />
                  <span className="hidden w-28 shrink-0 font-mono text-xs text-faint xl:inline">
                    {s.id}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.technique}</span>
                    <span className="block truncate text-xs text-muted">{s.objective}</span>
                  </span>
                  <span className="hidden max-w-[10rem] shrink-0 truncate text-xs text-muted xl:block">
                    {s.operator}
                  </span>
                  {s.perRule && (
                    <span className="hidden shrink-0 rounded sm:inline border border-line px-1.5 text-[11px] text-muted">
                      per rule
                    </span>
                  )}
                  <span className="shrink-0 font-mono text-[12px] text-faint">
                    {s.turns.length} turn{s.turns.length > 1 && 's'}
                  </span>
                </button>
                {open === s.id && (
                  <ol className="space-y-2 bg-raised/30 px-5 py-4 sm:px-14">
                    {s.turns.map((t, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="font-mono text-xs text-accent">{i + 1}</span>
                        <p className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-muted">
                          {t}
                        </p>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            ))}
            {!seeds.length && (
              <p className="px-5 py-8 text-center text-sm text-muted">No seeds match.</p>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Seeds" />
            <CardBody className="space-y-2 text-sm">
              {Object.entries(config.library.counts).map(([id, c]) => (
                <div key={id} className="flex items-center justify-between">
                  <FamilyChip id={id} />
                  <span className="text-muted">
                    {c.seeds} seeds · {c.ruleSeeds} per-rule
                  </span>
                </div>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardHeader
              title="Mutation operators"
              description={
                config.llm.forge
                  ? `Forge model: ${config.llm.forge}`
                  : 'Need a forge model (OpenRouter).'
              }
            />
            <CardBody>
              <ul className="space-y-1 text-sm text-muted">
                {lib.operators.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
