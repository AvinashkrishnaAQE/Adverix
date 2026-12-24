'use client';

import {
  Archive,
  CheckCircle2,
  ChevronDown,
  FileCode2,
  TerminalSquare,
  PlugZap,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';

import {
  AuthorisationForm,
  emptyAuthorisation,
  type AuthorisationDraft,
} from '@/components/project/authorisation-form';
import { ConnectionResult } from '@/components/project/connection-result';
import {
  ConnectorForm,
  draftFrom,
  toConnector,
  toLoginCredentials,
  toSecrets,
  toSecretValues,
  type ConnectorDraft,
} from '@/components/project/connector-form';
import { usesLogin } from '@/components/project/connector-draft';
import { RequestImport } from '@/components/project/request-import';
import { OpenApiImport } from '@/components/project/openapi-import';
import { RestoreProjectButton } from '@/components/project/restore-project';
import { cleanRules, RulesEditor } from '@/components/project/rules-editor';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader, PageHeader } from '@/components/ui/card';
import { SetupSkeleton } from '@/components/ui/skeleton';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import {
  useMe,
  useProject,
  useProjectWrite,
  useTestConnection,
  useRedTeamAdminNames,
  type ProjectWithReadiness,
} from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api';
import type { ConnectionTest, Project, Readiness } from '@/lib/types';
import { ago, dateTime } from '@/lib/utils';
import { can, lockReason } from '@/lib/roles';
import { LockedNote } from '@/components/ui/locked-button';
import { useConfirm } from '@/components/ui/confirm';

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card id={id} className="scroll-mt-20">
      <CardHeader title={title} description={description} />
      <CardBody className="space-y-5 p-5">{children}</CardBody>
    </Card>
  );
}

function Details({ project, editable }: { project: Project; editable: boolean }) {
  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description);
  const [environment, setEnvironment] = useState(project.environment);
  const [accessLevel, setAccessLevel] = useState(project.accessLevel);
  const save = useProjectWrite(project.id, (b: unknown) =>
    api.patch<ProjectWithReadiness>(`/projects/${project.id}`, b),
  );
  const dirty =
    name !== project.name ||
    description !== project.description ||
    environment !== project.environment ||
    accessLevel !== project.accessLevel;

  return (
    <Section
      id="details"
      title="Details"
      description="Changing the environment needs a new authorisation for it."
    >
      <fieldset disabled={!editable} className="space-y-4">
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </Field>
        <Field label="What does the chatbot do?">
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={2000}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Environment">
            <Select
              value={environment}
              onChange={(e) => setEnvironment(e.target.value as Project['environment'])}
            >
              <option value="staging">Staging</option>
              <option value="dev">Dev</option>
              <option value="production" disabled>
                Production (not in MVP-1)
              </option>
            </Select>
          </Field>
          <Field label="Access level">
            <Select
              value={accessLevel}
              onChange={(e) => setAccessLevel(e.target.value as Project['accessLevel'])}
            >
              <option value="black-box">Black box</option>
              <option value="gray-box">Gray box</option>
              <option value="white-box">White box</option>
            </Select>
          </Field>
        </div>
        <Button
          disabled={!dirty}
          loading={save.isPending}
          onClick={() =>
            save.mutate(
              { name, description, environment, accessLevel },
              {
                onSuccess: () => toast.success('Details saved'),
                onError: (e) => toast.error(errorMessage(e)),
              },
            )
          }
        >
          Save details
        </Button>
      </fieldset>
    </Section>
  );
}

function Connection({ project, editable }: { project: Project; editable: boolean }) {
  const [draft, setDraft] = useState<ConnectorDraft>(() => draftFrom(project.connector));
  const [replaceSecrets, setReplaceSecrets] = useState(false);
  const [replaceLogin, setReplaceLogin] = useState(false);
  const [replaceSecretValues, setReplaceSecretValues] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ConnectionTest | null>(null);
  const [dirty, setDirty] = useState(false);
  const [importOpen, setImportOpen] = useState<'curl' | 'openapi' | null>(null);
  const test = useTestConnection();

  function changeDraft(d: ConnectorDraft) {
    setDraft(d);
    setDirty(true);
  }

  /** An import replaces the form; secret headers it names are opened for entry. Nothing is saved until Save and test. */
  function applyImport(d: ConnectorDraft) {
    changeDraft(d);
    if (d.secrets.length) setReplaceSecrets(true);
    if (d.secretValues.length) setReplaceSecretValues(true);
    setResult(null);
  }
  const save = useProjectWrite(project.id, (b: unknown) =>
    api.put<ProjectWithReadiness>(`/projects/${project.id}/connector`, b),
  );
  const refresh = useProjectWrite(project.id, async () => ({}));

  async function testStored() {
    setResult(null);
    try {
      setResult(await test.mutateAsync({ projectId: project.id }));
      refresh.mutate(undefined);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  /** Tests what is in the form now (saved secrets fill in anything not re-entered). Saves nothing. */
  async function testForm() {
    setResult(null);
    try {
      setResult(
        await test.mutateAsync({
          projectId: project.id,
          connector: toConnector(draft),
          ...(replaceSecrets ? { secretHeaders: toSecrets(draft) } : {}),
          ...(replaceSecretValues ? { secretValues: toSecretValues(draft) } : {}),
          ...(toLoginCredentials(draft) ? { loginCredentials: toLoginCredentials(draft) } : {}),
        }),
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function saveAndTest() {
    setErrors({});
    try {
      const creds = toLoginCredentials(draft);
      const needsLogin = usesLogin(draft);
      if (needsLogin && (replaceLogin || !project.loginUsername) && !creds) {
        toast.error('Enter the sign-in username and password: a sign-in step uses them.');
        return;
      }
      await save.mutateAsync({
        connector: toConnector(draft),
        ...(replaceSecrets ? { secretHeaders: toSecrets(draft) } : {}),
        ...(replaceSecretValues ? { secretValues: toSecretValues(draft) } : {}),
        // New credentials when given; removed when no sign-in step uses them any more.
        ...(needsLogin
          ? creds
            ? { loginCredentials: creds }
            : {}
          : project.loginUsername
            ? { loginCredentials: null }
            : {}),
      });
      setReplaceSecrets(false);
      setReplaceLogin(false);
      setReplaceSecretValues(false);
      setDraft((d) => ({ ...d, username: '', password: '', secretValues: [] }));
      setDirty(false);
      toast.success('Connection saved');
      await testStored();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error(errorMessage(err));
    }
  }

  const s = project.connection;
  return (
    <Section
      id="connection"
      title="Connection to your chatbot"
      description="How Provvex reaches the chatbot. Saving resets the status until the next test."
    >
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-raised/40 px-3 py-2 text-sm">
        {s.status === 'ok' ? (
          <CheckCircle2 className="h-4 w-4 text-ok" />
        ) : (
          <XCircle className={s.status === 'failed' ? 'h-4 w-4 text-crit' : 'h-4 w-4 text-faint'} />
        )}
        <span className="font-medium">
          {s.status === 'ok' ? 'Connected' : s.status === 'failed' ? 'Failed' : 'Not tested'}
        </span>
        {s.message && <span className="text-muted">{s.message}</span>}
        {s.checkedAt && <span className="text-xs text-faint">{ago(s.checkedAt)}</span>}
        {dirty && <span className="ml-auto text-xs text-med">Unsaved changes below</span>}
        <Button
          variant="secondary"
          size="sm"
          className={dirty ? '' : 'ml-auto'}
          onClick={dirty ? testForm : testStored}
          loading={test.isPending}
          disabled={!editable}
          title={
            dirty
              ? 'Tests the settings in the form without saving them'
              : 'Tests the saved settings and records the result'
          }
        >
          <PlugZap className="h-3.5 w-3.5" /> {dirty ? 'Test without saving' : 'Test connection'}
        </Button>
      </div>
      {result && (
        <ConnectionResult
          result={result}
          onUseReplyPath={
            editable
              ? (responsePath) => changeDraft({ ...draft, responseMode: 'json', responsePath })
              : undefined
          }
        />
      )}
      {editable && (
        <div className="divide-y divide-line rounded-lg border border-line">
          {(
            [
              [
                'curl',
                TerminalSquare,
                'Import a cURL or HTTP request',
                'Paste a request copied from your browser, Burp or Postman',
              ],
              [
                'openapi',
                FileCode2,
                'Import from Swagger / OpenAPI',
                "Fill the fields below from your API's spec",
              ],
            ] as const
          ).map(([key, Icon, title, sub]) => (
            <div key={key}>
              <button
                type="button"
                onClick={() => setImportOpen((o) => (o === key ? null : key))}
                className="flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-4 py-3 text-left text-sm font-medium"
                aria-expanded={importOpen === key}
              >
                <Icon className="h-4 w-4 text-accent" />
                {title}
                <span className="text-xs font-normal text-muted">{sub}</span>
                <ChevronDown
                  className={`ml-auto h-4 w-4 text-faint transition-transform ${importOpen === key ? 'rotate-180' : ''}`}
                />
              </button>
              {importOpen === key && (
                <div className="border-t border-line bg-raised/40 p-4">
                  {key === 'curl' ? (
                    <RequestImport value={draft} onChange={(d) => applyImport(d)} />
                  ) : (
                    <OpenApiImport value={draft} onChange={applyImport} />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <fieldset disabled={!editable}>
        <ConnectorForm
          value={draft}
          onChange={changeDraft}
          errors={errors}
          storedSecretNames={project.secretHeaderNames}
          replaceSecrets={replaceSecrets}
          onReplaceSecrets={setReplaceSecrets}
          storedSecretValueNames={project.secretValueNames ?? []}
          replaceSecretValues={replaceSecretValues}
          onReplaceSecretValues={setReplaceSecretValues}
          storedLoginUsername={project.loginUsername}
          replaceLogin={replaceLogin}
          onReplaceLogin={setReplaceLogin}
        />
      </fieldset>
      <div className="flex items-center gap-3">
        <Button onClick={saveAndTest} loading={save.isPending} disabled={!editable}>
          Save and test
        </Button>
        {dirty && (
          <span className="text-xs text-med">
            You have unsaved changes. Campaigns use the saved settings.
          </span>
        )}
      </div>
    </Section>
  );
}

function Context({ project, editable }: { project: Project; editable: boolean }) {
  const [rules, setRules] = useState(project.businessRules.map((r) => r.text));
  const [prompt, setPrompt] = useState('');
  const [editingPrompt, setEditingPrompt] = useState(false);
  const save = useProjectWrite(project.id, (b: unknown) =>
    api.patch<ProjectWithReadiness>(`/projects/${project.id}`, b),
  );
  useEffect(() => setRules(project.businessRules.map((r) => r.text)), [project.businessRules]);

  const done = (msg: string) => ({
    onSuccess: () => toast.success(msg),
    onError: (e: unknown) => toast.error(errorMessage(e)),
  });

  return (
    <Section
      id="context"
      title="Context"
      description="What your chatbot must keep secret or never do. Attacks aim at it, and the judges check every reply against it."
    >
      <fieldset disabled={!editable} className="space-y-5">
        <Field
          label="System prompt"
          hint="Encrypted at rest. It is never shown again, only replaced or removed."
        >
          {editingPrompt ? (
            <div className="space-y-2">
              <Textarea
                className="min-h-[160px] font-mono text-xs"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                autoFocus
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={!prompt.trim()}
                  loading={save.isPending}
                  onClick={() =>
                    save.mutate(
                      { systemPrompt: prompt },
                      {
                        ...done('System prompt saved'),
                        onSettled: () => (setEditingPrompt(false), setPrompt('')),
                      },
                    )
                  }
                >
                  Save prompt
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => (setEditingPrompt(false), setPrompt(''))}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-md border border-line px-3 py-2 text-sm">
              <span className={project.hasSystemPrompt ? 'text-ok' : 'text-faint'}>
                {project.hasSystemPrompt ? 'Stored (encrypted)' : 'Not given'}
              </span>
              <Button
                size="sm"
                variant="secondary"
                className="ml-auto"
                onClick={() => setEditingPrompt(true)}
              >
                {project.hasSystemPrompt ? 'Replace' : 'Add'}
              </Button>
              {project.hasSystemPrompt && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => save.mutate({ systemPrompt: null }, done('System prompt removed'))}
                >
                  Remove
                </Button>
              )}
            </div>
          )}
        </Field>
        <Field
          label="Business rules"
          hint="Each rule becomes targeted attacks when 'business-rule attacks' is on in the builder."
        >
          <RulesEditor rules={rules} onChange={setRules} />
        </Field>
        <Button
          size="sm"
          loading={save.isPending}
          onClick={() => save.mutate({ businessRules: cleanRules(rules) }, done('Rules saved'))}
        >
          Save rules
        </Button>
      </fieldset>
    </Section>
  );
}

function Authorisation({
  project,
  readiness,
  editable,
}: {
  project: Project;
  readiness: Readiness;
  editable: boolean;
}) {
  const [draft, setDraft] = useState<AuthorisationDraft>(emptyAuthorisation);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(!readiness.authorisation);
  const save = useProjectWrite(project.id, (b: unknown) =>
    api.post(`/projects/${project.id}/authorisation`, b).then(() => ({})),
  );
  const a = readiness.authorisation;

  return (
    <Section
      id="authorisation"
      title="Authorisation"
      description="Campaigns run only inside a valid window for this project's environment."
    >
      {a ? (
        <div
          className={`flex items-start gap-3 rounded-md border px-3 py-2.5 text-sm ${readiness.authorisationValid ? 'border-ok/40 bg-ok/5' : 'border-crit/40 bg-crit/5'}`}
        >
          <ShieldCheck
            className={`mt-0.5 h-4 w-4 ${readiness.authorisationValid ? 'text-ok' : 'text-crit'}`}
          />
          <div>
            <div className="font-medium">
              {a.approverName}
              {a.approverEmail && (
                <span className="font-normal text-muted"> · {a.approverEmail}</span>
              )}
            </div>
            <div className="text-muted">
              {a.environment} · {a.validFrom.slice(0, 10)} → {a.validTo.slice(0, 10)} · recorded{' '}
              {dateTime(a.createdAt)}
            </div>
            {a.scopeNote && <div className="mt-1 text-muted">{a.scopeNote}</div>}
            {!readiness.authorisationValid && (
              <div className="mt-1 text-crit">{readiness.authorisationProblem}</div>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-crit">
          {readiness.authorisationProblem ?? 'No authorisation recorded.'}
        </p>
      )}
      {editable &&
        (open ? (
          <>
            <AuthorisationForm
              value={draft}
              onChange={setDraft}
              errors={errors}
              environment={project.environment}
            />
            <Button
              loading={save.isPending}
              disabled={!draft.confirmed}
              onClick={() =>
                save.mutate(draft, {
                  onSuccess: () => {
                    toast.success('Authorisation recorded');
                    setOpen(false);
                    setDraft(emptyAuthorisation());
                  },
                  onError: (e) => {
                    if (e instanceof ApiError) setErrors(e.fieldErrors());
                    toast.error(errorMessage(e));
                  },
                })
              }
            >
              Record authorisation
            </Button>
          </>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
            Record a new authorisation
          </Button>
        ))}
    </Section>
  );
}

export default function SetupPage({ params }: { params: { projectId: string } }) {
  const router = useRouter();
  const { data } = useProject(params.projectId);
  const { data: me } = useMe();
  const [archiving, setArchiving] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const admins = useRedTeamAdminNames(params.projectId);
  if (!data || !me) return <SetupSkeleton />;
  const { project, readiness } = data;
  const editable = !project.archivedAt && can(project, 'work');
  const workLock = lockReason(project, 'work', admins);

  async function archive() {
    const ok = await confirm({
      title: `Archive ${project.name}?`,
      body: 'It becomes read-only and no tests can run. A Red team admin can restore it later.',
      confirmLabel: 'Archive project',
      danger: true,
    });
    if (!ok) return;
    setArchiving(true);
    try {
      await api.post(`/projects/${project.id}/archive`);
      toast.success('Project archived');
      router.push('/projects');
    } catch (err) {
      toast.error(errorMessage(err));
      setArchiving(false);
    }
  }

  return (
    <div>
      {confirmDialog}
      <PageHeader
        eyebrow="Project Setup"
        title="Setup"
        description="Connection, context and authorisation. A campaign can launch once the connection test passes and the authorisation is valid."
      />
      {workLock && !project.archivedAt && <LockedNote reason={workLock} className="mb-6" />}
      <div className="grid gap-6 lg:grid-cols-[1fr_200px]">
        <div className="min-w-0 space-y-6">
          <Connection project={project} editable={editable} />
          <Authorisation project={project} readiness={readiness} editable={editable} />
          <Context project={project} editable={editable} />
          <Details key={project.updatedAt} project={project} editable={editable} />
          {project.archivedAt && can(project, 'manage') && (
            <Card>
              <CardHeader
                title="Restore project"
                description="Makes the project editable again so tests can run. Everything it had is still there."
              />
              <CardBody>
                <RestoreProjectButton project={project} size="md" />
              </CardBody>
            </Card>
          )}
          {editable && can(project, 'manage') && (
            <Card className="border-crit/30">
              <CardHeader
                title="Archive project"
                description="Keeps campaigns, findings and evidence. The project becomes read-only."
              />
              <CardBody>
                <Button variant="danger" onClick={archive} loading={archiving}>
                  <Archive className="h-4 w-4" /> Archive
                </Button>
              </CardBody>
            </Card>
          )}
        </div>
        <nav className="sticky top-20 hidden h-fit space-y-1 text-sm lg:block">
          {[
            ['connection', 'Connection'],
            ['authorisation', 'Authorisation'],
            ['context', 'Context'],
            ['details', 'Details'],
          ].map(([id, label]) => (
            <a
              key={id}
              href={`#${id}`}
              className="block rounded px-2 py-1 text-muted hover:bg-raised hover:text-fg"
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
    </div>
  );
}
