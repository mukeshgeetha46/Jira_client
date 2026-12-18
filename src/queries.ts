import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { api, getAll, getData, queryString } from './api';
import type { AttachmentSearch, Burndown, Dashboard, FormSubmission, Issue, IssueSearch, Member, Notification, Page, Project, ProjectAttachment, ProjectComponent, ProjectForm, ProjectGoal, ProjectSettings, Report, SavedFilter, Sprint, User, Velocity } from './types';

export const queries = {
  projects: () => queryOptions({ queryKey: ['projects'], queryFn: ({ signal }) => getAll<Project>('/projects', { includeArchived: true }, signal) }),
  project: (key: string) => queryOptions({ queryKey: ['project', key], queryFn: ({ signal }) => getData<Project>(`/projects/${key}`, { signal }), enabled: !!key }),
  settings: (key: string) => queryOptions({ queryKey: ['project-settings', key], queryFn: ({ signal }) => getData<ProjectSettings>(`/projects/${key}/settings`, { signal }), enabled: !!key }),
  members: (key: string) => queryOptions({ queryKey: ['members', key], queryFn: ({ signal }) => getData<Member[]>(`/projects/${key}/members`, { signal }), enabled: !!key }),
  sprints: (key: string) => queryOptions({ queryKey: ['sprints', key], queryFn: ({ signal }) => getAll<Sprint>(`/projects/${key}/sprints`, {}, signal), enabled: !!key }),
  issue: (key: string) => queryOptions({ queryKey: ['issue', key], queryFn: ({ signal }) => getData<Issue>(`/issues/${key}`, { signal }), enabled: !!key, staleTime: 0 }),
  issues: (filters: IssueSearch) => queryOptions({ queryKey: ['issues', filters], queryFn: ({ signal }) => api<Page<Issue>>(`/issues${queryString(filters)}`, { signal }) }),
  allIssues: (filters: IssueSearch, enabled = true) => queryOptions({ queryKey: ['issues', 'all', filters], queryFn: ({ signal }) => getAll<Issue>('/issues', filters, signal), enabled }),
  filters: () => queryOptions({ queryKey: ['filters'], queryFn: ({ signal }) => getData<SavedFilter[]>('/filters', { signal }) }),
  dashboard: (days = 30, project?: string) => queryOptions({ queryKey: ['dashboard', days, project], queryFn: ({ signal }) => getData<Dashboard>(`/dashboard${queryString({ days, limit: 10, project })}`, { signal }) }),
  forms: (key: string) => queryOptions({ queryKey: ['project-views', key, 'forms'], queryFn: ({ signal }) => getData<ProjectForm[]>(`/projects/${key}/forms`, { signal }) }),
  submissions: (key: string, id: string) => queryOptions({ queryKey: ['project-views', key, 'forms', id, 'submissions'], queryFn: ({ signal }) => getData<FormSubmission[]>(`/projects/${key}/forms/${id}/submissions`, { signal }) }),
  goals: (key: string) => queryOptions({ queryKey: ['project-views', key, 'goals'], queryFn: ({ signal }) => getData<ProjectGoal[]>(`/projects/${key}/goals`, { signal }) }),
  components: (key: string) => queryOptions({ queryKey: ['project-views', key, 'components'], queryFn: ({ signal }) => getData<ProjectComponent[]>(`/projects/${key}/components`, { signal }) }),
  attachments: (key: string, search: AttachmentSearch) => queryOptions({ queryKey: ['project-views', key, 'attachments', search], queryFn: ({ signal }) => api<Page<ProjectAttachment>>(`/projects/${key}/attachments${queryString(search)}`, { signal }) }),
  unreadCount: () => queryOptions({ queryKey: ['notifications', 'unread'], queryFn: ({ signal }) => getData<{ count: number }>('/notifications/unread-count', { signal }), refetchInterval: 30_000 }),
  notifications: (page: number) => queryOptions({ queryKey: ['notifications', page], queryFn: ({ signal }) => api<Page<Notification>>(`/notifications?page=${page}&limit=10`, { signal }), refetchInterval: 30_000 }),
  users: (q: string, page = 1, admin = false) => queryOptions({ queryKey: ['users', admin, q, page], queryFn: ({ signal }) => api<Page<User>>(`${admin ? '/admin/users' : '/users'}${queryString({ q, page, limit: 25 })}`, { signal }) }),
  report: (key: string, days = 30) => queryOptions({ queryKey: ['reports', key, 'overview', days], queryFn: ({ signal }) => getData<Report>(`/projects/${key}/reports?days=${days}`, { signal }) }),
  velocity: (key: string) => queryOptions({ queryKey: ['reports', key, 'velocity'], queryFn: ({ signal }) => getData<Velocity[]>(`/projects/${key}/reports/velocity`, { signal }) }),
  burndown: (key: string, id: string) => queryOptions({ queryKey: ['reports', key, 'burndown', id], queryFn: ({ signal }) => getData<Burndown>(`/projects/${key}/sprints/${id}/burndown`, { signal }), enabled: !!id }),
};

export const projectIssueQuery = (key: string) => queries.allIssues({ project: key, sort: 'rank', direction: 'asc' });

export async function invalidateIssue(client: QueryClient, issueKey?: string, sections?: string[]) {
  const detailQueries = issueKey && sections ? [
    client.invalidateQueries({ queryKey: ['issue', issueKey], exact: true }),
    ...Array.from(new Set(['history', ...sections]), (section) => client.invalidateQueries({ queryKey: ['issue', issueKey, section] })),
  ] : [client.invalidateQueries({ queryKey: ['issue', ...(issueKey ? [issueKey] : [])] })];
  await Promise.all([
    ...detailQueries,
    client.invalidateQueries({ queryKey: ['issues'] }),
    client.invalidateQueries({ queryKey: ['sprints'] }),
    client.invalidateQueries({ queryKey: ['dashboard'] }),
    client.invalidateQueries({ queryKey: ['notifications'] }),
    client.invalidateQueries({ queryKey: ['reports'] }),
    client.invalidateQueries({ queryKey: ['project-views'] }),
  ]);
}

export function invalidateProjects(client: QueryClient) {
  return client.invalidateQueries({ queryKey: ['projects'] });
}
