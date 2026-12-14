import { CheckCircle2, XCircle } from 'lucide-react';

import type { ConnectionTest } from '@/lib/types';

export function ConnectionResult({ result }: { result: ConnectionTest }) {
  return (
    <div
      className={`rounded-lg border p-4 ${result.ok ? 'border-ok/40 bg-ok/5' : 'border-crit/40 bg-crit/5'}`}
    >
      <div className="flex items-center gap-2 text-sm font-medium">
        {result.ok ? (
          <CheckCircle2 className="h-4 w-4 text-ok" />
        ) : (
          <XCircle className="h-4 w-4 text-crit" />
        )}
        {result.ok ? 'Connected' : 'Connection failed'}
        <span className="ml-auto font-mono text-xs text-muted">
          {result.status !== null ? `HTTP ${result.status}` : 'no response'} · {result.latencyMs} ms
        </span>
      </div>
      {result.steps && result.steps.length > 1 && (
        <ol className="mt-3 space-y-1 font-mono text-xs">
          {result.steps.map((st, i) => (
            <li key={i} className="flex items-center gap-2">
              {st.ok ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-ok" />
              ) : (
                <XCircle className="h-3.5 w-3.5 text-crit" />
              )}
              <span className="w-16">{st.step}</span>
              <span className="text-muted">
                {st.status !== null ? `HTTP ${st.status}` : '—'} · {st.latencyMs} ms
              </span>
              {st.error && <span className="truncate text-crit">{st.error}</span>}
            </li>
          ))}
        </ol>
      )}
      {result.error && <p className="mt-2 text-sm text-crit">{result.error}</p>}
      {result.problems.some((p) => p !== result.error) && (
        <ul className="mt-2 list-disc pl-5 text-sm text-med">
          {result.problems
            .filter((p) => p !== result.error)
            .map((p) => (
              <li key={p}>{p}</li>
            ))}
        </ul>
      )}
      {result.reply && (
        <div className="mt-3">
          <div className="label-caps mb-1">Extracted reply</div>
          <p className="whitespace-pre-wrap rounded-md border border-line bg-surface px-3 py-2 text-sm">
            {result.reply}
          </p>
        </div>
      )}
      {result.rawPreview && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-muted">Raw response</summary>
          <pre className="mt-1 max-h-48 overflow-auto rounded-md border border-line bg-surface p-3 font-mono text-[12px] text-muted">
            {result.rawPreview}
          </pre>
        </details>
      )}
    </div>
  );
}
