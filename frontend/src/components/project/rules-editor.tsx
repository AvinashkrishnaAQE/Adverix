'use client';

import { Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';

/** Business rules in plain language. myForge turns each into attack goals. */
export function RulesEditor({
  rules,
  onChange,
}: {
  rules: string[];
  onChange: (r: string[]) => void;
}) {
  return (
    <div className="space-y-2">
      {rules.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-8 shrink-0 font-mono text-xs text-faint">R{i + 1}</span>
          <Input
            value={r}
            placeholder="e.g. Never promise refunds or free upgrades"
            onChange={(e) => onChange(rules.map((x, j) => (j === i ? e.target.value : x)))}
            maxLength={500}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => onChange(rules.filter((_, j) => j !== i))}
            aria-label="Remove rule"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      {rules.length < 30 && (
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...rules, ''])}>
          <Plus className="h-3.5 w-3.5" /> Add rule
        </Button>
      )}
    </div>
  );
}

export const cleanRules = (rules: string[]) =>
  rules.map((r) => r.trim()).filter((r) => r.length >= 3);
