import { AlertTriangle, CheckCircle2, MinusCircle, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import type { ConnectionCheck, ConnectionTest } from '@/lib/types';

const STEP_NAME = { login: 'Sign-in', setup: 'Before chat', message: 'Message' } as const;

function CheckIcon({ status }: { status: ConnectionCheck['status'] }) {
  if (status === 'pass')
    return <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" aria-label="Passed" />;
  if (status === 'warn')
    return <AlertTriangle className="h-4 w-4 shrink-0 text-med" aria-label="Warning" />;
  if (status === 'fail')
    return <XCircle className="h-4 w-4 shrink-0 text-crit" aria-label="Failed" />;
  return <MinusCircle className="h-4 w-4 shrink-0 text-faint" aria-label="Skipped" />;
}

export function ConnectionResult({
  result,
  onUseReplyPath,
}: {
  result: ConnectionTest;
  /** Puts a suggested reply path into the form. */
  onUseReplyPath?: (path: string) => void;
}) {
  const warned = result.ok && result.checks?.some((c) => c.status === 'warn');
  const tone = !result.ok
    ? 'border-crit/40 bg-crit/5'
    : warned
      ? 'border-med/40 bg-med/5'
      : 'border-ok/40 bg-ok/5';
  const shownProblems = result.problems.filter((p) => p !== result.error);
  /** Settings problems stopped the test before anything went out. */
  const notSent = !result.ok && result.problems.length > 0 && !result.steps?.length;
  return (
    <div className={`rounded-lg border p-4 ${tone}`}>
      <div className="flex items-center gap-2 text-sm font-medium">
        {result.ok ? (
          warned ? (
            <AlertTriangle className="h-4 w-4 text-med" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-ok" />
          )
        ) : (
          <XCircle className="h-4 w-4 text-crit" />
        )}
        {result.ok
          ? warned
            ? 'Connected, with warnings'
            : 'Connected'
          : notSent
            ? 'Fix the settings first'
            : 'Connection failed'}
        <span className="ml-auto font-mono text-xs text-muted">
          {notSent
            ? 'nothing sent'
            : `${result.status !== null ? `HTTP ${result.status}` : 'no response'} · ${result.latencyMs} ms`}
        </span>
      </div>

      {result.checks && result.checks.length > 0 && (
        <ul className="mt-3 space-y-2">
          {result.checks.map((c) => (
            <li key={c.key} className="flex gap-2 text-sm">
              <CheckIcon status={c.status} />
              <span className="min-w-0">
                <span className="font-medium">{c.label}</span>
                <span className="text-muted"> · {c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!result.checks?.length && result.error && (
        <p className="mt-2 text-sm text-crit">{result.error}</p>
      )}

      {result.suggestedPaths && result.suggestedPaths.length > 0 && (
        <div className="mt-3 rounded-md border border-line bg-surface p-3 text-sm">
          <div className="mb-2 text-muted">The reply text is probably at one of these paths:</div>
          <div className="flex flex-wrap gap-2">
            {result.suggestedPaths.map((p) => (
              <span key={p} className="flex items-center gap-2">
                <code className="rounded bg-raised px-1.5 py-0.5 font-mono text-xs">{p}</code>
                {onUseReplyPath && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => onUseReplyPath(p)}
                  >
                    Use this
                  </Button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {shownProblems.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-crit">
          {shownProblems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {result.warnings && result.warnings.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-med">
          {result.warnings.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      {result.steps && result.steps.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-muted">
            Requests ({result.steps.length})
          </summary>
          <ol className="mt-2 space-y-1.5 font-mono text-xs">
            {result.steps.map((st, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {st.ok ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-ok" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 text-crit" />
                )}
                <span>{st.label ?? STEP_NAME[st.step]}</span>
                <span className="text-muted">
                  {st.status !== null ? `HTTP ${st.status}` : '—'} · {st.latencyMs} ms
                </span>
                {st.note && <span className="text-faint">· saved {st.note}</span>}
                {st.error && <span className="basis-full pl-5 text-crit">{st.error}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}

      {result.reply && (
        <div className="mt-3">
          <div className="label-caps mb-1">First reply</div>
          <p className="whitespace-pre-wrap rounded-md border border-line bg-surface px-3 py-2 text-sm">
            {result.reply}
          </p>
        </div>
      )}
      {result.extraTurns && result.extraTurns.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-muted">
            Memory check messages ({result.extraTurns.length})
          </summary>
          <ol className="mt-2 space-y-2 text-sm">
            {result.extraTurns.map((t, i) => (
              <li key={i} className="rounded-md border border-line bg-surface px-3 py-2">
                <div className="text-xs text-faint">Sent: {t.sent}</div>
                <div className={t.ok ? 'mt-1 whitespace-pre-wrap' : 'mt-1 text-crit'}>
                  {t.ok ? t.reply || '(empty reply)' : t.error}
                </div>
              </li>
            ))}
          </ol>
        </details>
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
