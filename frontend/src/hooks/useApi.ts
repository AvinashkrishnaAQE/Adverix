'use client';

import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';

import { api } from '@/lib/api';
import type {
  AccuracyState,
  LabelCounts,
  LabelItem,
  AppConfig,
  AuditEntry,
  Paginated,
  Attack,
  Campaign,
  CampaignReport,
  CampaignEvent,
  ConnectionTest,
  FindingDetail,
  FindingRow,
  InviteResult,
  Library,
  Project,
  ProjectMember,
  ProjectPeople,
  ProjectRole,
  Readiness,
  Role,
  SearchResults,
  SignedInSession,
  Scorecard,
  User,
  WorkspaceOverview,
  WorkspaceUser,
} from '@/lib/types';

// ---------------------------------------------------------------- session & config

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<{ user: User }>('/auth/me').then((r) => r.user),
    staleTime: 60_000,
  });
}

/**
 * Signs out and wipes everything cached for this person, so the next one to sign in on this
 * browser never sees their name or data. Every sign-out button must use this.
 */
export function useSignOut() {
  const qc = useQueryClient();
  const router = useRouter();
  return async () => {
    await api.post('/auth/logout').catch(() => undefined);
    await qc.cancelQueries();
    qc.clear();
    router.replace('/login');
    router.refresh();
  };
}

export function useConfig() {
  return useQuery({
    queryKey: ['config'],
    queryFn: () => api.get<AppConfig>('/config'),
    staleTime: 5 * 60_000,
  });
}

export function useLibrary() {
  return useQuery({
    queryKey: ['library'],
    queryFn: () => api.get<Library>('/library'),
    staleTime: 5 * 60_000,
  });
}

// ---------------------------------------------------------------- my account

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { currentPassword: string; newPassword: string }) =>
      api.post<{ ok: true; signedOut: number }>('/auth/password', v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['me'] });
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
  });
}

export function useSessions() {
  return useQuery({
    queryKey: ['sessions'],
    queryFn: () =>
      api.get<{ sessions: SignedInSession[] }>('/auth/sessions').then((r) => r.sessions),
  });
}

export function useRevokeSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => api.delete<unknown>(`/auth/sessions/${sessionId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }),
  });
}

export function useRevokeOtherSessions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ signedOut: number }>('/auth/sessions/revoke-others'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sessions'] }),
  });
}

// ---------------------------------------------------------------- workspace (admin)

export function useUsers(enabled = true) {
  return useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<{ users: WorkspaceUser[] }>('/users').then((r) => r.users),
    enabled,
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { name: string; email: string }) =>
      api.post<{ user: WorkspaceUser; invite: InviteResult }>('/users', v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

/** A fresh invite for someone who hasn't set their password yet; the old link stops working. */
export function useResendInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ invite: InviteResult }>(`/users/${id}/invite`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['audit'] }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...v }: { id: string; name?: string; role?: Role; isActive?: boolean }) =>
      api.patch<{ ok: true }>(`/users/${id}`, v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

/** Newest first, one numbered page; `action` is a prefix such as "auth." or "user.". */
/** One page of a log: '/audit' (workspace) or '/projects/:id/audit' (one project's own log). */
export function useAuditLog(path: string, action: string, page: number, pageSize: number) {
  return useQuery({
    queryKey: ['audit', path, action, page, pageSize],
    queryFn: () => {
      const q = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (action) q.set('action', action);
      return api.get<Paginated<AuditEntry>>(`${path}?${q}`);
    },
    // Keep the current page on screen while the next one loads.
    placeholderData: (prev) => prev,
  });
}

export function useSearch(q: string) {
  const term = q.trim();
  return useQuery({
    queryKey: ['search', term],
    queryFn: () => api.get<SearchResults>(`/search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}

// ---------------------------------------------------------------- projects

export function useProjects() {
  return useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<{ projects: Project[] }>('/projects').then((r) => r.projects),
  });
}

export type ProjectWithReadiness = { project: Project; readiness: Readiness };

export function useProject(projectId: string) {
  return useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api.get<ProjectWithReadiness>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  });
}

/**
 * Readiness, scorecard and open findings for several projects at once (the Projects page).
 * The query keys match the single-project hooks, so both share one cache.
 */
export function useProjectOverviews(projectIds: string[]) {
  const detail = useQueries({
    queries: projectIds.map((id) => ({
      queryKey: ['project', id],
      queryFn: () => api.get<ProjectWithReadiness>(`/projects/${id}`),
    })),
  });
  const scorecards = useQueries({
    queries: projectIds.map((id) => ({
      queryKey: ['scorecard', id],
      queryFn: () => api.get<Scorecard>(`/projects/${id}/scorecard`),
    })),
  });
  const findings = useQueries({
    queries: projectIds.map((id) => ({
      queryKey: ['findings', id, 'status=open'],
      queryFn: () =>
        api
          .get<{ findings: FindingRow[] }>(`/projects/${id}/findings?status=open`)
          .then((r) => r.findings),
    })),
  });
  return projectIds.map((_, i) => ({
    readiness: detail[i]?.data?.readiness,
    scorecard: scorecards[i]?.data,
    findings: findings[i]?.data,
    failed: Boolean(detail[i]?.isError || scorecards[i]?.isError || findings[i]?.isError),
    loading: Boolean(detail[i]?.isLoading || scorecards[i]?.isLoading || findings[i]?.isLoading),
  }));
}

/** Writes that return { project, readiness } refresh the cached project and the list. */
export function useProjectWrite<V>(
  projectId: string,
  fn: (v: V) => Promise<Partial<ProjectWithReadiness>>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      if (data.project && data.readiness) qc.setQueryData(['project', projectId], data);
      else qc.invalidateQueries({ queryKey: ['project', projectId] });
      qc.invalidateQueries({ queryKey: ['projects'] });
    },
  });
}

/** Brings an archived project back; refreshes the project and the project list. */
export function useRestoreProject(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>(`/projects/${projectId}/restore`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project', projectId] });
      qc.invalidateQueries({ queryKey: ['projects'] });
    },
  });
}

/** Workspace monitoring numbers (workspace admins only). */
export function useWorkspaceOverview(enabled = true) {
  return useQuery({
    queryKey: ['workspace-overview'],
    queryFn: () => api.get<WorkspaceOverview>('/workspace/overview'),
    enabled,
  });
}

// ---------------------------------------------------------------- project people

export function useProjectPeople(projectId: string) {
  return useQuery({
    queryKey: ['people', projectId],
    queryFn: () => api.get<ProjectPeople>(`/projects/${projectId}/members`),
    enabled: Boolean(projectId),
  });
}

/** The people on several projects at once (same cache as useProjectPeople). */
export function useTeams(projectIds: string[]) {
  return useQueries({
    queries: projectIds.map((id) => ({
      queryKey: ['people', id],
      queryFn: () => api.get<ProjectPeople>(`/projects/${id}/members`),
    })),
  });
}

/** A Red team admin sends a fresh invite to someone on their project who hasn't joined yet. */
export function useResendMemberInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, userId }: { projectId: string; userId: string }) =>
      api.post<{ invite: InviteResult }>(`/projects/${projectId}/members/${userId}/invite`),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ['people', v.projectId] });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

/** Names of the people to ask when something is locked: the project's own Red team admins. */
export function useRedTeamAdminNames(projectId: string): string[] {
  const { data } = useProjectPeople(projectId);
  return (data?.members ?? [])
    .filter((m) => m.role === 'red_team_admin' && m.isActive)
    .map((m) => m.name);
}

function usePeopleChange<V, R>(projectId: string, fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['people', projectId] });
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['audit'] });
    },
  });
}

export function useAddMember(projectId: string) {
  return usePeopleChange(projectId, (v: { email: string; name?: string; role: ProjectRole }) =>
    api.post<{ member: ProjectMember; invite: InviteResult | null }>(
      `/projects/${projectId}/members`,
      v,
    ),
  );
}

export function useUpdateMember(projectId: string) {
  return usePeopleChange(projectId, ({ userId, role }: { userId: string; role: ProjectRole }) =>
    api.patch<{ ok: true }>(`/projects/${projectId}/members/${userId}`, { role }),
  );
}

export function useRemoveMember(projectId: string) {
  return usePeopleChange(projectId, (userId: string) =>
    api.delete<{ ok: true }>(`/projects/${projectId}/members/${userId}`),
  );
}

export function useTestConnection() {
  return useMutation({
    mutationFn: (body: unknown) => api.post<ConnectionTest>('/projects/test-connection', body),
  });
}

// ---------------------------------------------------------------- campaigns

export function useCampaigns(projectId: string, poll = false) {
  return useQuery({
    queryKey: ['campaigns', projectId],
    queryFn: () =>
      api
        .get<{ campaigns: Campaign[] }>(`/projects/${projectId}/campaigns`)
        .then((r) => r.campaigns),
    refetchInterval: poll ? 3000 : false,
  });
}

export type CampaignDetail = {
  campaign: Campaign;
  findings: {
    id: string;
    code: string;
    title: string;
    severity: FindingRow['severity'];
    status: FindingRow['status'];
    is_new: boolean;
  }[];
  byFamily: { family: string; status: string; n: number }[];
};

const isActive = (c?: Campaign) => c?.status === 'queued' || c?.status === 'running';

export function useCampaign(projectId: string, campaignId: string | null) {
  return useQuery({
    queryKey: ['campaign', projectId, campaignId],
    queryFn: () => api.get<CampaignDetail>(`/projects/${projectId}/campaigns/${campaignId}`),
    enabled: Boolean(campaignId),
    refetchInterval: (q) => (isActive(q.state.data?.campaign) ? 1500 : false),
  });
}

export function useCampaignAttacks(projectId: string, campaignId: string | null, active: boolean) {
  return useQuery({
    queryKey: ['attacks', projectId, campaignId],
    queryFn: () =>
      api
        .get<{ attacks: Attack[] }>(`/projects/${projectId}/campaigns/${campaignId}/attacks`)
        .then((r) => r.attacks),
    enabled: Boolean(campaignId),
    refetchInterval: active ? 3000 : false,
  });
}

export function useCampaignReport(projectId: string, campaignId: string) {
  return useQuery({
    queryKey: ['report', projectId, campaignId],
    queryFn: () => api.get<CampaignReport>(`/projects/${projectId}/campaigns/${campaignId}/report`),
    retry: false,
  });
}

export function fetchEvents(projectId: string, campaignId: string, after: number) {
  return api.get<{ events: CampaignEvent[]; status: Campaign['status'] }>(
    `/projects/${projectId}/campaigns/${campaignId}/events?after=${after}`,
  );
}

// ---------------------------------------------------------------- findings & score

export interface FindingFilter {
  severity?: string;
  status?: string;
  family?: string;
}

export function useFindings(projectId: string, filter: FindingFilter = {}) {
  const qs = new URLSearchParams(
    Object.entries(filter).filter(([, v]) => v) as [string, string][],
  ).toString();
  return useQuery({
    queryKey: ['findings', projectId, qs],
    queryFn: () =>
      api
        .get<{ findings: FindingRow[] }>(`/projects/${projectId}/findings${qs ? `?${qs}` : ''}`)
        .then((r) => r.findings),
  });
}

export function useFinding(projectId: string, findingId: string) {
  return useQuery({
    queryKey: ['finding', projectId, findingId],
    queryFn: () =>
      api
        .get<{ finding: FindingDetail }>(`/projects/${projectId}/findings/${findingId}`)
        .then((r) => r.finding),
  });
}

export function useScorecard(projectId: string) {
  return useQuery({
    queryKey: ['scorecard', projectId],
    queryFn: () => api.get<Scorecard>(`/projects/${projectId}/scorecard`),
  });
}

// ---------------------------------------------------------------- judge accuracy

export function useAccuracy(projectId: string) {
  return useQuery({
    queryKey: ['accuracy', projectId],
    queryFn: () => api.get<AccuracyState>(`/projects/${projectId}/judge`),
    // Poll while a run is in progress.
    refetchInterval: (q) => (q.state.data?.latest?.status === 'running' ? 2000 : false),
  });
}

export function useLabelQueue(projectId: string, show: 'unlabelled' | 'labelled' | 'all') {
  return useQuery({
    queryKey: ['label-queue', projectId, show],
    queryFn: () =>
      api.get<{ attacks: LabelItem[]; counts: LabelCounts }>(
        `/projects/${projectId}/judge/attacks?show=${show}`,
      ),
  });
}
