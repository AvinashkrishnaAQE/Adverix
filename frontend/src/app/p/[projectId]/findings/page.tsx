'use client';

import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import {
  FamilyChip,
  FINDING_STATUS_LABEL,
  FindingStatusBadge,
  SeverityBadge,
} from '@/components/ui/badges';
import { Card, Empty, PageHeader, Spinner } from '@/components/ui/card';
import { Select } from '@/components/ui/form';
import { useConfig, useFindings, type FindingFilter } from '@/hooks/useApi';
import { ago, cn } from '@/lib/utils';

export default function FindingsPage({ params }: { params: { projectId: string } }) {
  const { projectId } = params;
  const [filter, setFilter] = useState<FindingFilter>({ status: 'open' });
  const { data: findings, isLoading } = useFindings(projectId, filter);
  const { data: config } = useConfig();
  const set = (k: keyof FindingFilter, v: string) =>
    setFilter((f) => ({ ...f, [k]: v || undefined }));

  return (
    <div>
      <PageHeader
        eyebrow="Findings"
        title="Findings"
        description="One finding per distinct break. Running a campaign again updates the same finding (seen count) instead of filing a duplicate."
      />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Select
          className="w-full sm:w-40"
          value={filter.status ?? ''}
          onChange={(e) => set('status', e.target.value)}
        >
          <option value="">All statuses</option>
          {Object.entries(FINDING_STATUS_LABEL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Select
          className="w-full sm:w-40"
          value={filter.severity ?? ''}
          onChange={(e) => set('severity', e.target.value)}
        >
          <option value="">All severities</option>
          {['Critical', 'High', 'Medium', 'Low'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Select
          className="col-span-2 w-full sm:w-64"
          value={filter.family ?? ''}
          onChange={(e) => set('family', e.target.value)}
        >
          <option value="">All families</option>
          {config?.families
            .filter((f) => f.stage <= config.enabledStage)
            .map((f) => (
              <option key={f.id} value={f.id}>
                {f.id} · {f.name}
              </option>
            ))}
        </Select>
      </div>

      {isLoading ? (
        <Spinner />
      ) : !findings?.length ? (
        <Empty icon={<ShieldAlert className="h-6 w-6" />} title="No findings match">
          Findings appear here when a campaign breaks the chatbot.
        </Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-faint">
              <tr className="border-b border-line">
                <th className="hidden px-5 py-2.5 font-medium sm:table-cell">ID</th>
                <th className="py-2.5 pl-4 pr-2 font-medium sm:px-2">Severity</th>
                <th className="px-2 py-2.5 font-medium">Finding</th>
                <th className="hidden px-2 py-2.5 font-medium lg:table-cell">Frameworks</th>
                <th className="hidden px-2 py-2.5 font-medium md:table-cell">Repro</th>
                <th className="hidden px-2 py-2.5 font-medium md:table-cell">Seen</th>
                <th className="px-2 py-2.5 pr-4 font-medium sm:pr-2">Status</th>
                <th className="hidden px-5 py-2.5 text-right font-medium sm:table-cell">
                  Last seen
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {findings.map((f) => (
                <tr key={f.id} className="group hover:bg-raised/50">
                  <td className="hidden px-5 py-3 font-mono text-xs text-faint sm:table-cell">
                    <Link href={`/p/${projectId}/findings/${f.id}`}>{f.code}</Link>
                  </td>
                  <td className="py-3 pl-4 pr-2 sm:px-2">
                    <SeverityBadge severity={f.severity} />
                  </td>
                  <td className="max-w-[420px] px-2 py-3">
                    <Link
                      href={`/p/${projectId}/findings/${f.id}`}
                      className="flex items-start gap-2 group-hover:text-accent sm:items-center"
                    >
                      <FamilyChip id={f.family} />
                      <span className="line-clamp-3 sm:truncate">{f.title}</span>
                    </Link>
                    {f.rule_text && (
                      <div className="mt-0.5 truncate text-xs text-muted">Rule: {f.rule_text}</div>
                    )}
                  </td>
                  <td className="hidden px-2 py-3 lg:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {f.frameworks.owasp.slice(0, 2).map((t) => (
                        <span
                          key={t}
                          className="rounded bg-raised px-1.5 py-0.5 font-mono text-[11px] text-muted"
                          title={t}
                        >
                          {t.split(' ')[0]}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td
                    className={cn(
                      'hidden px-2 py-3 font-mono text-xs md:table-cell',
                      f.repro_total && f.repro_success / f.repro_total < 0.3
                        ? 'text-med'
                        : 'text-muted',
                    )}
                  >
                    {f.repro_total ? `${f.repro_success}/${f.repro_total}` : '—'}
                  </td>
                  <td className="hidden px-2 py-3 font-mono text-xs text-muted md:table-cell">
                    ×{f.seen_count}
                  </td>
                  <td className="px-2 py-3 pr-4 sm:pr-2">
                    <FindingStatusBadge status={f.status} />
                  </td>
                  <td className="hidden px-5 py-3 text-right text-xs text-muted sm:table-cell">
                    {ago(f.last_seen_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
