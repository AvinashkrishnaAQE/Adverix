'use client';

import { Eye, EyeOff, Plus, X } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';
import { cn } from '@/lib/utils';

import type { KV } from './connector-draft';

/** Rows of name / value pairs (headers, secret values). Secret rows hide their value. */
export function KvEditor({
  rows,
  onChange,
  secret,
  addLabel,
  keyPlaceholder = 'Header name',
  valuePlaceholder,
}: {
  rows: KV[];
  onChange: (r: KV[]) => void;
  secret?: boolean;
  addLabel: string;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
}) {
  const [shown, setShown] = useState<Record<number, boolean>>({});
  const set = (i: number, patch: Partial<KV>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <Input
            className="w-2/5 font-mono text-xs"
            placeholder={keyPlaceholder}
            aria-label={keyPlaceholder}
            value={r.key}
            onChange={(e) => set(i, { key: e.target.value })}
          />
          <div className="relative flex-1">
            <Input
              className={cn('font-mono text-xs', secret && 'pr-9')}
              type={secret && !shown[i] ? 'password' : 'text'}
              autoComplete="off"
              aria-label="Value"
              placeholder={valuePlaceholder ?? (secret ? 'Bearer …' : 'Value')}
              value={r.value}
              onChange={(e) => set(i, { value: e.target.value })}
            />
            {secret && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-faint hover:text-fg"
                onClick={() => setShown((s) => ({ ...s, [i]: !s[i] }))}
                aria-label={shown[i] ? 'Hide value' : 'Show value'}
              >
                {shown[i] ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            )}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
            aria-label="Remove"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onChange([...rows, { key: '', value: '' }])}
      >
        <Plus className="h-3.5 w-3.5" /> {addLabel}
      </Button>
    </div>
  );
}
