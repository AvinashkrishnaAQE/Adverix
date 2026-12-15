'use client';

import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';
import type {
  AccuracyState,
  LabelCounts,
  LabelItem,
  AppConfig,
  Attack,
  Campaign,
  CampaignReport,
  CampaignEvent,
  ConnectionTest,
  FindingDetail,
  FindingRow,
  Library,
  Project,
  Readiness,
  Scorecard,
  User,
} from '@/lib/types';

// ---------------------------------------------------------------- session & config

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<{ user: User }>('/auth/me').then((r) => r.user),
    staleTime: 60_000,
  });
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
