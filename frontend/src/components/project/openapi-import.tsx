'use client';

import { FileUp, Info } from 'lucide-react';
import { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import {
  draftFromSpec,
  parseSpec,
  suggestPicks,
  type ParsedSpec,
  type SpecPicks,
} from '@/lib/openapi';

import type { ConnectorDraft } from './connector-form';

const MAX_BYTES = 5 * 1024 * 1024;

/** Wizard: paste or upload an OpenAPI 3.x doc, confirm the detected endpoints, then fill the connection form. */
export function OpenApiImport({
  value,
  onChange,
}: {
  value: ConnectorDraft;
  onChange: (d: ConnectorDraft) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [spec, setSpec] = useState<ParsedSpec | null>(null);
  const [picks, setPicks] = useState<SpecPicks>({ login: '', setup: '', chat: '' });
  const [base, setBase] = useState('http://localhost:8080');
  const [notes, setNotes] = useState<string[] | null>(null);

  function read(source: string) {
    setError('');
    setNotes(null);
    try {
      const parsed = parseSpec(source);
      setSpec(parsed);
      setPicks(suggestPicks(parsed));
      if (/^https?:\/\//.test(parsed.server)) setBase(parsed.server);
    } catch (err) {
      setSpec(null);
      setError((err as Error).message);
    }
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError('The file is larger than 5 MB.');
      return;
    }
    const content = await file.text();
    setText(content);
    read(content);
  }

  function apply() {
    if (!spec) return;
    const { draft, notes: n } = draftFromSpec(spec, picks, base);
    onChange({ ...draft, username: value.username, password: value.password });
    setNotes(n);
  }

  const ops = spec?.operations ?? [];
  const writeOps = ops.filter((o) => o.method === 'POST' || o.method === 'PUT');
  const options = (list: typeof ops, none?: string) => (
    <>
      {none !== undefined && <option value="">{none}</option>}
      {list.map((o) => (
        <option key={o.id} value={o.id}>
          {o.id}
          {o.summary ? ` — ${o.summary}` : ''}
        </option>
      ))}
    </>
  );

  return (
    <div className="space-y-4">
      <Field
        label="OpenAPI document"
        hint="OpenAPI 3.x, JSON or YAML. Read in your browser; nothing is sent anywhere. FastAPI apps publish it at /openapi.json."
      >
        <Textarea
          className="min-h-[110px] font-mono text-xs"
          spellCheck={false}
          placeholder='{"openapi": "3.1.0", "paths": { … }}'
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => read(text)}
          disabled={!text.trim()}
        >
          Read document
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
          <FileUp className="h-3.5 w-3.5" /> Upload file
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.yaml,.yml,application/json,application/yaml,text/yaml"
          className="hidden"
          onChange={(e) => {
            void upload(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {error && <span className="text-xs text-crit">{error}</span>}
      </div>

      {spec && (
        <div className="space-y-4 rounded-md border border-line p-4">
          <div className="text-sm">
            <span className="font-medium">{spec.title}</span>
            {spec.version && <span className="text-muted"> · v{spec.version}</span>}
            <span className="text-muted"> · {ops.length} operations</span>
          </div>
          <Field
            label="Base URL"
            hint={
              spec.server && !/^https?:\/\//.test(spec.server)
                ? `The spec's server path "${spec.server}" is added after this.`
                : 'Where the app runs. Endpoint paths are added after this.'
            }
          >
            <Input
              className="font-mono text-xs"
              value={base}
              onChange={(e) => setBase(e.target.value)}
            />
          </Field>
          <Field
            label="Chat endpoint"
            hint="The request that sends a message and returns the bot's reply."
          >
            <Select
              value={picks.chat}
              onChange={(e) => setPicks({ ...picks, chat: e.target.value })}
            >
              {options(writeOps, 'Choose…')}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Login endpoint" optional hint="Returns a token used on every request.">
              <Select
                value={picks.login}
                onChange={(e) => setPicks({ ...picks, login: e.target.value })}
              >
                {options(writeOps, 'None')}
              </Select>
            </Field>
            <Field
              label="Setup request"
              optional
              hint="Creates the conversation the chat URL needs."
            >
              <Select
                value={picks.setup}
                onChange={(e) => setPicks({ ...picks, setup: e.target.value })}
              >
                {options(writeOps, 'None')}
              </Select>
            </Field>
          </div>
          <div className="flex items-center gap-3">
            <Button
              type="button"
              size="sm"
              onClick={apply}
              disabled={!picks.chat || !/^https?:\/\/.+/.test(base.trim())}
            >
              Apply to form
            </Button>
            <span className="text-xs text-muted">
              Replaces the connection fields below. You can still edit them.
            </span>
          </div>
          {notes && (
            <div className="rounded-md border border-line bg-raised/40 p-3 text-xs">
              <div className="mb-1 flex items-center gap-1.5 font-medium">
                <Info className="h-3.5 w-3.5 text-accent" /> Applied.{' '}
                {notes.length ? 'Check these:' : 'Nothing left to check: test the connection.'}
              </div>
              {notes.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 text-muted">
                  {notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
