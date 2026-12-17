'use client';

import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import type { ValueSource } from '@/lib/types';
import { cn } from '@/lib/utils';

import type { ConnectorDraft, ExtractDraft, StepDraft, StepTemplate } from './connector-draft';
import { KvEditor } from './kv-editor';

const FROM_LABEL: Record<ValueSource['from'], string> = {
  body: 'Body path',
  header: 'Header',
  cookie: 'Cookie',
  regex: 'Pattern',
};
const FROM_PLACEHOLDER: Record<ValueSource['from'], string> = {
  body: 'data.id',
  header: 'X-Session-Id',
  cookie: 'sessionid',
  regex: 'token=([A-Za-z0-9]+)',
};

/** Values to save from a response: {{name}} ← body path / header / cookie / pattern. */
export function ExtractEditor({
  rows,
  onChange,
  max = 8,
  addLabel = 'Save a value',
}: {
  rows: ExtractDraft[];
  onChange: (r: ExtractDraft[]) => void;
  max?: number;
  addLabel?: string;
}) {
  const set = (i: number, patch: Partial<ExtractDraft>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.map((e, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <div className="flex w-full items-center gap-1 sm:w-auto">
            <span className="font-mono text-xs text-faint">{'{{'}</span>
            <Input
              className="w-full font-mono text-xs sm:w-36"
              placeholder="conversation_id"
              aria-label="Placeholder name"
              value={e.name}
              onChange={(ev) => set(i, { name: ev.target.value })}
            />
            <span className="font-mono text-xs text-faint">{'}}'}</span>
          </div>
          <span className="text-faint" aria-hidden>
            ←
          </span>
          <Select
            className="w-[8.5rem] shrink-0"
            aria-label="Read from"
            value={e.from}
            onChange={(ev) => set(i, { from: ev.target.value as ValueSource['from'] })}
          >
            {(Object.keys(FROM_LABEL) as ValueSource['from'][]).map((f) => (
              <option key={f} value={f}>
                {FROM_LABEL[f]}
              </option>
            ))}
          </Select>
          <Input
            className="min-w-0 flex-1 font-mono text-xs"
            placeholder={FROM_PLACEHOLDER[e.from]}
            aria-label={FROM_LABEL[e.from]}
            value={e.path}
            onChange={(ev) => set(i, { path: ev.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Remove"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      {rows.length < max && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => onChange([...rows, { name: '', from: 'body', path: '' }])}
        >
          <Plus className="h-3.5 w-3.5" /> {addLabel}
        </Button>
      )}
    </div>
  );
}

function StepCard({
  step,
  title,
  onChange,
  onRemove,
  onMove,
  canUp,
  canDown,
  placeholderHint,
}: {
  step: StepDraft;
  title: string;
  onChange: (s: StepDraft) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
  canUp: boolean;
  canDown: boolean;
  placeholderHint: string;
}) {
  const set = (patch: Partial<StepDraft>) => onChange({ ...step, ...patch });
  return (
    <div className="rounded-lg border border-line bg-raised/30 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="whitespace-nowrap text-sm font-semibold">{title}</span>
        <Input
          className="order-last h-8 w-full text-xs sm:order-none sm:w-auto sm:max-w-[16rem]"
          placeholder="Name, e.g. Get CSRF token"
          aria-label="Step name"
          value={step.name}
          onChange={(e) => set({ name: e.target.value })}
        />
        <div className="ml-auto flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Move up"
            disabled={!canUp}
            onClick={() => onMove(-1)}
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Move down"
            disabled={!canDown}
            onClick={() => onMove(1)}
          >
            <ArrowDown className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Remove step"
            onClick={onRemove}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[110px_1fr]">
          <Field label="Method">
            <Select
              value={step.method}
              onChange={(e) => set({ method: e.target.value as StepDraft['method'] })}
            >
              {(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          </Field>
          <Field label="URL" hint={placeholderHint}>
            <Input
              className="font-mono text-xs"
              placeholder="https://app.example.com/api/auth/login"
              value={step.url}
              onChange={(e) => set({ url: e.target.value })}
            />
          </Field>
        </div>
        {step.method !== 'GET' && (
          <Field
            label="Body"
            hint="Filled in according to its Content-Type header: JSON, form (a=1&b=2) or plain text."
          >
            <Textarea
              className="min-h-[72px] font-mono text-xs"
              spellCheck={false}
              value={step.bodyTemplate}
              onChange={(e) => set({ bodyTemplate: e.target.value })}
            />
          </Field>
        )}
        <Field label="Headers" optional>
          <KvEditor
            rows={step.headers}
            onChange={(headers) => set({ headers })}
            addLabel="Add header"
          />
        </Field>
        <Field
          label="Save from the response"
          optional
          hint="Each saved value becomes a placeholder for the next requests. Cookies are kept automatically."
        >
          <ExtractEditor rows={step.extract} onChange={(extract) => set({ extract })} />
        </Field>
      </div>
    </div>
  );
}

/** An ordered list of steps, with ready-made templates to add. */
export function StepList({
  kind,
  value,
  onChange,
  templates,
  base,
}: {
  kind: 'signIn' | 'beforeChat';
  value: ConnectorDraft;
  onChange: (d: ConnectorDraft) => void;
  templates: StepTemplate[];
  /** The app's base URL, so templates can fill a likely URL. */
  base: string;
}) {
  const [adding, setAdding] = useState(false);
  const steps = value[kind];
  const setSteps = (next: StepDraft[]) => onChange({ ...value, [kind]: next });
  const label = kind === 'signIn' ? 'Sign-in' : 'Before chat';
  const hint =
    kind === 'signIn'
      ? 'Can use {{username}}, {{password}}, {{secret.NAME}} and values saved by earlier sign-in steps.'
      : 'Can use {{session_id}}, {{secret.NAME}}, sign-in values and values saved by earlier steps.';
  return (
    <div className="space-y-3">
      {steps.map((s, i) => (
        <StepCard
          key={i}
          step={s}
          title={`${label} ${i + 1}`}
          placeholderHint={hint}
          canUp={i > 0}
          canDown={i < steps.length - 1}
          onChange={(next) => setSteps(steps.map((x, j) => (j === i ? next : x)))}
          onRemove={() => setSteps(steps.filter((_, j) => j !== i))}
          onMove={(dir) => {
            const next = [...steps];
            [next[i], next[i + dir]] = [next[i + dir], next[i]];
            setSteps(next);
          }}
        />
      ))}
      {steps.length < 5 &&
        (adding ? (
          <div className="rounded-lg border border-dashed border-line p-3">
            <div className="mb-2 flex items-center">
              <span className="text-sm font-medium">Add a step</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ml-auto"
                aria-label="Cancel"
                onClick={() => setAdding(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {templates.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    onChange(t.apply(value, base));
                    setAdding(false);
                  }}
                  className={cn(
                    'rounded-md border border-line p-3 text-left transition-colors hover:border-faint',
                  )}
                >
                  <div className="text-sm font-medium">{t.label}</div>
                  <div className="mt-0.5 text-xs text-muted">{t.description}</div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Button type="button" variant="secondary" size="sm" onClick={() => setAdding(true)}>
            <Plus className="h-3.5 w-3.5" /> Add {kind === 'signIn' ? 'a sign-in' : 'a before-chat'}{' '}
            step
          </Button>
        ))}
    </div>
  );
}
