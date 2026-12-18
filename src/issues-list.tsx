import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { api, errorMessage } from './api';
import { queries } from './queries';
import type { IssueSearch, IssueSummary } from './types';
import { Avatar, Button, EmptyState, ErrorState, Icon, IssueAnchor, Pagination, PriorityMark, Skeleton, StatusBadge, dateLabel, useToast } from './ui';

export type TableSelection = { keys: Set<string>; toggle: (key: string) => void; togglePage: (keys: string[]) => void };

export function IssueTable({ issues, emptyTitle = 'No issues', compact = false, selection }: { issues: (IssueSummary & { assigneeName?: string | null; typeName?: string })[]; emptyTitle?: string; compact?: boolean; selection?: TableSelection }) {
  if (!issues.length) return <EmptyState icon="list" title={emptyTitle} text="Issues that match your view will appear here."/>;
  return <div className="table-scroll"><table className={`issue-table ${compact ? 'compact-table' : ''}`}><thead><tr><th><div className="issue-cell">{selection && <input type="checkbox" aria-label="Select all issues on this page" checked={issues.every((issue) => selection.keys.has(issue.issueKey))} onChange={() => selection.togglePage(issues.map((issue) => issue.issueKey))}/>}Issue</div></th><th>Status</th><th>Priority</th>{!compact && <th>Assignee</th>}<th>Due date</th></tr></thead><tbody>
    {issues.map((issue) => <tr key={issue.id}><td><div className="issue-cell">{selection && <input type="checkbox" aria-label={`Select ${issue.issueKey}`} checked={selection.keys.has(issue.issueKey)} onChange={() => selection.toggle(issue.issueKey)}/>}<IssueAnchor issueKey={issue.issueKey} className="issue-row-link"><div className="issue-row-key"><span className={`issue-type-icon ${issue.typeName?.toLowerCase() || 'task'}`}><Icon name={issue.typeName?.toLowerCase() === 'epic' ? 'layers' : 'check'} size={12}/></span>{issue.issueKey}</div><div className="issue-row-title">{issue.title}</div><span className="mobile-issue-meta"><StatusBadge status={issue.statusName} category={issue.statusCategory}/><PriorityMark priority={issue.priority}/></span></IssueAnchor></div></td><td><StatusBadge status={issue.statusName} category={issue.statusCategory}/></td><td><PriorityMark priority={issue.priority}/></td>{!compact && <td><div className="table-person"><Avatar name={issue.assigneeName} size="small"/><span>{issue.assigneeName || 'Unassigned'}</span></div></td>}<td className="muted">{dateLabel(issue.dueDate)}</td></tr>)}
  </tbody></table></div>;
}

export function IssueList({ filters, emptyTitle }: { filters: IssueSearch; emptyTitle?: string }) {
  const [page, setPage] = useState(1);
  const result = useQuery(queries.issues({ ...filters, page, limit: 15 }));
  return <div className="card issue-list-card">{result.isPending ? <Skeleton rows={6}/> : result.isError ? <ErrorState error={result.error} retry={() => void result.refetch()}/> : <>
    <IssueTable issues={result.data.data} emptyTitle={emptyTitle}/><Pagination {...result.data.pagination} setPage={setPage}/>
  </>}</div>;
}

export function SearchPage() {
  const [params] = useSearchParams();
  const term = params.get('q') || '';
  const assignee = params.get('assignee') || undefined;
  return <div className="page"><header className="page-heading"><div><h1>{term ? 'Search results' : assignee ? 'Assigned issues' : 'All issues'}</h1><p>{term ? `Matching “${term}” across your projects.` : assignee ? 'Browse issues assigned to you.' : 'Browse issues across your projects.'}</p></div></header><IssueList key={`${term}:${assignee || ''}`} filters={{ q: term, assignee }} emptyTitle="No matching issues"/></div>;
}

export function SavedFilterPage() {
  const { filterId = '' } = useParams();
  const query = useQuery(queries.filters());
  const client = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const filter = query.data?.find((item) => item.id === filterId);
  if (query.isPending) return <div className="page"><Skeleton/></div>;
  if (query.isError) return <div className="page"><ErrorState error={query.error} retry={() => void query.refetch()}/></div>;
  if (!filter) return <div className="page"><EmptyState icon="bookmark" title="Filter not found"/></div>;
  return <div className="page"><header className="page-heading"><div><h1>{filter.name}</h1><p>Saved issue filter</p></div><Button className="secondary danger-text" icon="trash" disabled={pending} onClick={async () => { if (!confirm(`Delete saved filter ${filter.name}?`)) return; setPending(true); try { await api(`/filters/${filter.id}`, { method: 'DELETE' }); await client.invalidateQueries({ queryKey: ['filters'] }); toast('Filter deleted'); navigate('/search'); } catch (error) { toast(errorMessage(error), 'error'); setPending(false); } }}>Delete filter</Button></header><IssueList key={filter.id} filters={filter.query}/></div>;
}
