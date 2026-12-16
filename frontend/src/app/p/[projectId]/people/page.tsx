'use client';

import { LogOut, Send, UserMinus, UserPlus, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';

import { InviteOutcome, initials } from '@/components/people/invite-outcome';
import { RoleAbilities, RoleTag } from '@/components/project/role-badge';
import { Button } from '@/components/ui/button';
import { Card, Empty, PageHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form';
import { LockedButton, LockedNote } from '@/components/ui/locked-button';
import { UsersSkeleton } from '@/components/ui/skeleton';
import {
  useAddMember,
  useMe,
  useProject,
  useProjectPeople,
  useRemoveMember,
  useUpdateMember,
} from '@/hooks/useApi';
import { ApiError, errorMessage } from '@/lib/api';
import { lockReason, PROJECT_ROLE_LABEL, PROJECT_ROLE_SUMMARY, withArticle } from '@/lib/roles';
import type { InviteResult, ProjectMember, ProjectRole } from '@/lib/types';
import { ago, cn } from '@/lib/utils';

const ROLE_ORDER: ProjectRole[] = ['admin', 'tester', 'viewer'];

/** The three roles side by side, so everyone can see what each one means here. */
function RolesExplained({ yours }: { yours: ProjectRole }) {
  return (
    <Card className="p-4 sm:p-5">
      <h2 className="text-sm font-semibold">What each role can do here</h2>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {ROLE_ORDER.map((r) => (
          <div
            key={r}
            className={cn(
              'rounded-lg border p-3.5',
              r === yours ? 'border-accent/50 bg-accent/[0.05]' : 'border-line',
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <RoleTag role={r} />
              {r === yours && <span className="text-[11px] font-medium text-accent">You</span>}
            </div>
            <p className="mt-2 text-xs text-muted">{PROJECT_ROLE_SUMMARY[r]}</p>
            <div className="mt-3">
              <RoleAbilities role={r} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function RolePicker({
  value,
  onChange,
}: {
  value: ProjectRole;
  onChange: (r: ProjectRole) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Role on this project</legend>
      <div className="space-y-1.5">
        {ROLE_ORDER.map((r) => (
          <label
            key={r}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm transition-colors',
              value === r ? 'border-accent bg-accent/[0.07]' : 'border-line hover:border-faint',
            )}
          >
            <input
              type="radio"
              name="project-role"
              value={r}
              checked={value === r}
              onChange={() => onChange(r)}
            />
            <span className="font-medium">{PROJECT_ROLE_LABEL[r]}</span>
            <span className="text-muted">{PROJECT_ROLE_SUMMARY[r]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function AddPerson({
  projectId,
  projectName,
  open,
  onClose,
}: {
  projectId: string;
  projectName: string;
  open: boolean;
  onClose: () => void;
}) {
  const add = useAddMember(projectId);
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [needsName, setNeedsName] = useState(false);
  const [role, setRole] = useState<ProjectRole>('tester');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [invited, setInvited] = useState<{ email: string; invite: InviteResult } | null>(null);

  function close() {
    onClose();
    setTimeout(() => {
      setEmail('');
      setName('');
      setNeedsName(false);
      setRole('tester');
      setErrors({});
      setInvited(null);
    }, 150);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) found.email = 'Enter a valid email address.';
    if (needsName && name.trim().length < 2) found.name = 'Enter their name.';
    setErrors(found);
    if (Object.keys(found).length) return;
    try {
      const r = await add.mutateAsync({
        email: email.trim(),
        name: needsName ? name.trim() : undefined,
        role,
      });
      if (r.invite) setInvited({ email: r.member.email, invite: r.invite });
      else {
        toast.success(
          `${r.member.name} is now ${withArticle(PROJECT_ROLE_LABEL[role])} on ${projectName}. We let them know by email.`,
        );
        close();
      }
    } catch (err) {
      const fields = err instanceof ApiError ? err.fieldErrors() : {};
      if (fields.name) {
        // New to Adverix: ask for their name, then try again.
        setNeedsName(true);
        setErrors({});
      } else if (err instanceof ApiError && err.status === 409) setErrors({ email: err.message });
      else if (Object.keys(fields).length) setErrors(fields);
      else toast.error(errorMessage(err));
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title={
        invited ? (invited.invite.emailed ? 'Invite sent' : 'Added to the project') : 'Add a person'
      }
      description={
        invited
          ? undefined
          : `Add someone who already uses Adverix, or type a new email to invite them to ${projectName}.`
      }
    >
      {invited ? (
        <>
          <InviteOutcome email={invited.email} invite={invited.invite} />
          <div className="mt-5 flex justify-end">
            <Button onClick={close}>Done</Button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Work email" htmlFor="m-email" error={errors.email}>
            <Input
              id="m-email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setNeedsName(false);
              }}
              autoComplete="off"
              autoFocus
            />
          </Field>
          {needsName && (
            <Field
              label="Their name"
              htmlFor="m-name"
              error={errors.name}
              hint="They're new to Adverix. We'll email them an invite to set a password."
            >
              <Input
                id="m-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                autoFocus
              />
            </Field>
          )}
          <RolePicker value={role} onChange={setRole} />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={add.isPending}>
              {needsName ? <Send className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
              {add.isPending ? 'Adding…' : needsName ? 'Send invite' : 'Add to project'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

type Leaving = { member: ProjectMember; self: boolean } | null;

function ConfirmRemove({
  projectId,
  projectName,
  leaving,
  onClose,
}: {
  projectId: string;
  projectName: string;
  leaving: Leaving;
  onClose: () => void;
}) {
  const remove = useRemoveMember(projectId);
  const router = useRouter();
  const m = leaving?.member;

  async function go() {
    if (!leaving || !m) return;
    try {
      await remove.mutateAsync(m.userId);
      if (leaving.self) {
        toast.success(`You left ${projectName}.`);
        router.replace('/projects');
      } else toast.success(`${m.name} is no longer on ${projectName}.`);
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Dialog
      open={Boolean(leaving)}
      onClose={onClose}
      title={
        leaving?.self ? `Leave ${projectName}?` : `Remove ${m?.name ?? ''} from ${projectName}?`
      }
      description={
        leaving?.self
          ? "You won't see this project any more. A Project admin can add you back."
          : 'They lose access to this project only. Their past tests, findings and labels stay, with their name on them.'
      }
    >
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" onClick={go} disabled={remove.isPending}>
          {leaving?.self ? <LogOut className="h-4 w-4" /> : <UserMinus className="h-4 w-4" />}
          {remove.isPending ? 'Working…' : leaving?.self ? 'Leave project' : 'Remove'}
        </Button>
      </div>
    </Dialog>
  );
}

function MemberRow({
  projectId,
  m,
  isMe,
  canManage,
  onRemove,
}: {
  projectId: string;
  m: ProjectMember;
  isMe: boolean;
  canManage: boolean;
  onRemove: (l: Leaving) => void;
}) {
  const update = useUpdateMember(projectId);

  async function setRole(role: ProjectRole) {
    try {
      await update.mutateAsync({ userId: m.userId, role });
      toast.success(`${m.name} is now ${withArticle(PROJECT_ROLE_LABEL[role])}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  const status = !m.isActive
    ? { text: 'Access blocked', cls: 'text-faint' }
    : m.invitePending
      ? { text: 'Invited', cls: 'text-med' }
      : { text: 'Active', cls: 'text-ok' };

  return (
    <li
      className={cn(
        'grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_150px_170px_150px]',
        !m.isActive && 'opacity-60',
      )}
    >
      <span className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-raised text-xs font-semibold">
        {initials(m.name)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">
          {m.name}
          {isMe && <span className="font-normal text-muted"> (you)</span>}
        </span>
        <span className="block truncate text-xs text-faint">{m.email}</span>
      </span>
      <span className="col-start-2 md:col-start-auto">
        {canManage && !isMe ? (
          <Select
            value={m.role}
            onChange={(e) => setRole(e.target.value as ProjectRole)}
            disabled={update.isPending || !m.isActive}
            aria-label={`Role for ${m.name} on this project`}
            className="h-8 w-36"
          >
            {ROLE_ORDER.map((r) => (
              <option key={r} value={r}>
                {PROJECT_ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        ) : (
          <RoleTag role={m.role} />
        )}
      </span>
      <span className="col-start-2 text-xs md:col-start-auto">
        <span className={cn('font-medium', status.cls)}>{status.text}</span>
        <span className="block text-faint">
          {m.invitePending && m.isActive
            ? 'Not signed in yet'
            : m.lastLoginAt
              ? `Last sign-in ${ago(m.lastLoginAt)}`
              : 'Never signed in'}
        </span>
      </span>
      <span className="col-start-2 flex md:col-start-auto md:justify-end">
        {isMe ? (
          <Button variant="ghost" size="sm" onClick={() => onRemove({ member: m, self: true })}>
            <LogOut className="h-3.5 w-3.5" /> Leave
          </Button>
        ) : canManage ? (
          <Button variant="ghost" size="sm" onClick={() => onRemove({ member: m, self: false })}>
            <UserMinus className="h-3.5 w-3.5" /> Remove
          </Button>
        ) : null}
      </span>
    </li>
  );
}

export default function PeoplePage({ params }: { params: { projectId: string } }) {
  const { projectId } = params;
  const { data: me } = useMe();
  const { data: pr } = useProject(projectId);
  const { data, isLoading, error } = useProjectPeople(projectId);
  const [adding, setAdding] = useState(false);
  const [leaving, setLeaving] = useState<Leaving>(null);

  if (isLoading || !pr || !me) return <UsersSkeleton />;
  if (error || !data)
    return (
      <Empty icon={<Users className="h-6 w-6" />} title="Could not load the people">
        {errorMessage(error)}
      </Empty>
    );

  const project = pr.project;
  const admins = data.members.filter((m) => m.role === 'admin' && m.isActive).map((m) => m.name);
  const locked = lockReason(project, 'manage', admins);
  const archived = Boolean(project.archivedAt);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={project.name}
        title="People"
        description={`Who's on ${project.name} and what each person can do here. You're ${withArticle(
          PROJECT_ROLE_LABEL[data.you.role],
        )}.`}
        actions={
          data.canManage ? (
            <Button onClick={() => setAdding(true)}>
              <UserPlus className="h-4 w-4" /> Add a person
            </Button>
          ) : (
            <LockedButton
              reason={archived ? 'Restore the project before changing its people.' : (locked ?? '')}
            >
              Add a person
            </LockedButton>
          )
        }
      />
      {!data.canManage && (
        <LockedNote
          reason={
            archived
              ? 'This project is archived, so its people can’t change. A Project admin can restore it.'
              : (locked ?? '')
          }
        />
      )}
      <Card>
        <div className="hidden grid-cols-[auto_minmax(0,1fr)_150px_170px_150px] gap-x-3 border-b border-line px-5 py-2 text-xs font-medium text-muted md:grid">
          <span className="w-9" />
          <span>Person</span>
          <span>Role here</span>
          <span>Status</span>
          <span />
        </div>
        <ul className="divide-y divide-line">
          {data.members.map((m) => (
            <MemberRow
              key={m.userId}
              projectId={projectId}
              m={m}
              isMe={m.userId === me.id}
              canManage={data.canManage}
              onRemove={setLeaving}
            />
          ))}
        </ul>
        {data.workspaceAdmins.length > 0 && (
          <p className="border-t border-line px-4 py-3 text-xs text-muted sm:px-5">
            Also able to open and manage this project as workspace admins:{' '}
            <span className="text-fg">{data.workspaceAdmins.map((a) => a.name).join(', ')}</span>.
          </p>
        )}
      </Card>
      {data.members.length === 1 && data.canManage && (
        <p className="text-sm text-muted">
          It&apos;s just you here so far.{' '}
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="font-medium text-accent hover:underline"
          >
            Add a person
          </button>{' '}
          to share the work.
        </p>
      )}
      <RolesExplained yours={data.you.role} />
      <AddPerson
        projectId={projectId}
        projectName={project.name}
        open={adding}
        onClose={() => setAdding(false)}
      />
      <ConfirmRemove
        projectId={projectId}
        projectName={project.name}
        leaving={leaving}
        onClose={() => setLeaving(null)}
      />
    </div>
  );
}
