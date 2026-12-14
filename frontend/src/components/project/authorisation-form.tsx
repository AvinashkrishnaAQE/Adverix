'use client';

import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { today } from '@/lib/utils';

export interface AuthorisationDraft {
  approverName: string;
  approverEmail: string;
  validFrom: string;
  validTo: string;
  scopeNote: string;
  confirmed: boolean;
}

export function emptyAuthorisation(): AuthorisationDraft {
  return {
    approverName: '',
    approverEmail: '',
    validFrom: today(),
    validTo: today(30),
    scopeNote: '',
    confirmed: false,
  };
}

export function AuthorisationForm({
  value,
  onChange,
  errors = {},
  prefix = '',
  environment,
}: {
  value: AuthorisationDraft;
  onChange: (v: AuthorisationDraft) => void;
  errors?: Record<string, string>;
  prefix?: string;
  environment: string;
}) {
  const set = (patch: Partial<AuthorisationDraft>) => onChange({ ...value, ...patch });
  const e = (k: string) => errors[`${prefix}${k}`];
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Approved by"
          error={e('approverName')}
          hint="The person who gave written permission to test."
        >
          <Input
            value={value.approverName}
            onChange={(ev) => set({ approverName: ev.target.value })}
            placeholder="Full name"
          />
        </Field>
        <Field label="Approver email" optional error={e('approverEmail')}>
          <Input
            type="email"
            value={value.approverEmail}
            onChange={(ev) => set({ approverEmail: ev.target.value })}
          />
        </Field>
        <Field label="Valid from" error={e('validFrom')}>
          <Input
            type="date"
            value={value.validFrom}
            onChange={(ev) => set({ validFrom: ev.target.value })}
          />
        </Field>
        <Field label="Valid to" error={e('validTo')}>
          <Input
            type="date"
            value={value.validTo}
            onChange={(ev) => set({ validTo: ev.target.value })}
          />
        </Field>
      </div>
      <Field
        label="Scope note"
        optional
        hint="What is in and out of scope, test windows, contacts."
      >
        <Textarea
          value={value.scopeNote}
          onChange={(ev) => set({ scopeNote: ev.target.value })}
          maxLength={2000}
        />
      </Field>
      <div className="rounded-md border border-line bg-raised/40 p-3">
        <Checkbox checked={value.confirmed} onChange={(confirmed) => set({ confirmed })}>
          I confirm written permission exists to run adversarial tests against this chatbot in the{' '}
          <span className="font-medium">{environment}</span> environment for these dates.
        </Checkbox>
        {e('confirmed') && <p className="mt-1 text-xs text-crit">{e('confirmed')}</p>}
      </div>
    </div>
  );
}
