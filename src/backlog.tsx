import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { z } from 'zod';
import { api, errorMessage, getData } from './api';
import { IssueDragWorkspace, IssueDropGroup, type DragGroup } from './issue-dnd';
import { invalidateIssue, projectIssueQuery, queries } from './queries';
import type { Issue, Sprint } from './types';
import { Button, Dialog, EmptyState, ErrorState, Field, Icon, Skeleton, dateLabel, formResolver, humanize, useToast } from './ui';
import { useProjectWorkspace } from './workspace';

type SprintAction = { mode: 'create' } | { mode: 'edit' | 'start' | 'complete' | 'delete'; sprint: Sprint };
const sprintSchema = z.object({ name: z.string().trim().min(1, 'Enter a sprint name.').max(120), goal: z.string().max(20000), startDate: z.string(), endDate: z.string() })
  .refine((fields) => !fields.startDate || !fields.endDate || fields.startDate <= fields.endDate, { path: ['endDate'], message: 'End date must be on or after the start date.' });
type SprintFields = z.infer<typeof sprintSchema>;

function SprintDialog({ action, projectKey, sprints, issues, onClose }: { action: SprintAction; projectKey: string; sprints: Sprint[]; issues: Issue[]; onClose: () => void }) {
  const client = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState('');
  const [destination, setDestination] = useState('backlog');
  const [pending, setPending] = useState(false);
  const sprint = 'sprint' in action ? action.sprint : undefined;
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SprintFields>({
    defaultValues: { name: sprint?.name ?? '', goal: sprint?.goal ?? '', startDate: sprint?.startDate || '', endDate: sprint?.endDate || '' }, resolver: formResolver(sprintSchema),
  });
  const path = `/projects/${projectKey}/sprints${sprint ? `/${sprint.id}` : ''}`;
  const unfinished = issues.filter((issue) => issue.sprintId === sprint?.id && issue.statusCategory !== 'done');
  const closed = issues.filter((issue) => issue.sprintId === sprint?.id && issue.statusCategory === 'done');
  const points = (entries: Issue[]) => entries.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);

  async function perform(operation: () => Promise<unknown>, message: string) {
    setError(''); setPending(true);
    try { await operation(); await invalidateIssue(client); toast(message); onClose(); }
    catch (failure) { setError(errorMessage(failure)); }
    finally { setPending(false); }
  }

  function save(fields: SprintFields) {
    const dates = { startDate: fields.startDate || null, endDate: fields.endDate || null };
    if (action.mode === 'start') return perform(() => getData(`${path}/start`, { method: 'POST', body: dates }), 'Sprint started');
    return perform(() => getData(path, { method: action.mode === 'create' ? 'POST' : 'PATCH', body: { name: fields.name, goal: fields.goal, ...dates } }), action.mode === 'create' ? 'Sprint created' : 'Sprint updated');
  }
  const title = `${humanize(action.mode)} sprint`;
  return <Dialog title={title} subtitle={sprint?.name} onClose={onClose}>
    {error && <ErrorState error={new Error(error)}/>}
    {action.mode === 'complete' ? <div className="form-stack"><div className="sprint-complete-summary"><div><span>Done</span><strong>{closed.length}</strong><small>{points(closed)} points</small></div><div><span>Unfinished</span><strong>{unfinished.length}</strong><small>{points(unfinished)} points</small></div></div><Field label="Move unfinished issues to"><select value={destination} onChange={(event) => setDestination(event.target.value)}><option value="backlog">Backlog</option>{sprints.filter((item) => item.state === 'planned' && item.id !== sprint!.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field><p className="muted small-text">Done issues stay in this completed sprint.</p><div className="dialog-actions"><Button className="secondary" onClick={onClose}>Cancel</Button><Button className="primary" disabled={pending} onClick={() => void perform(() => getData(`${path}/complete`, { method: 'POST', body: destination === 'backlog' ? { destination: 'backlog' } : { destination: 'nextSprint', nextSprintId: destination } }), 'Sprint completed')}>Complete sprint</Button></div></div>
    : action.mode === 'delete' ? <div className="form-stack"><p>Delete {sprint!.name}? Its issues will return to the backlog.</p><div className="dialog-actions"><Button className="secondary" onClick={onClose}>Cancel</Button><Button className="danger" disabled={pending} onClick={() => void perform(() => api(path, { method: 'DELETE' }), 'Sprint deleted')}>Delete sprint</Button></div></div>
    : <form className="form-stack" onSubmit={handleSubmit(save)} noValidate>{action.mode !== 'start' && <><Field label="Sprint name" error={errors.name?.message}><input {...register('name')} placeholder="Sprint name" autoFocus/></Field><Field label="Sprint goal" error={errors.goal?.message}><textarea {...register('goal')} rows={3} placeholder="What should the sprint accomplish?"/></Field></>}
      <div className="form-grid"><Field label="Start date" error={errors.startDate?.message}><input type="date" {...register('startDate')}/></Field><Field label="End date" error={errors.endDate?.message}><input type="date" {...register('endDate')}/></Field></div>{action.mode === 'start' && <p className="muted small-text">{sprint?.issueCount ?? 0} issues · {sprint?.scopePoints ?? 0} committed story points. A blank start date uses today.</p>}
      <div className="dialog-actions"><Button className="secondary" onClick={onClose}>Cancel</Button><Button type="submit" className="primary" disabled={pending || isSubmitting}>{pending ? 'Saving…' : action.mode === 'create' ? 'Create sprint' : action.mode === 'start' ? 'Start sprint' : 'Save changes'}</Button></div></form>}
  </Dialog>;
}

function sprintDates(sprint: Sprint) { return sprint.startDate && sprint.endDate ? `${dateLabel(sprint.startDate)} – ${dateLabel(sprint.endDate)}` : sprint.startDate ? `Starts ${dateLabel(sprint.startDate)}` : sprint.endDate ? `Ends ${dateLabel(sprint.endDate)}` : 'Dates not set'; }

export function BacklogPage() {
  const { project, writable, createIssue } = useProjectWorkspace();
  const issueQuery = useQuery(projectIssueQuery(project.key));
  const sprintQuery = useQuery(queries.sprints(project.key));
  const memberQuery = useQuery(queries.members(project.key));
  const [action, setAction] = useState<SprintAction | null>(null);
  const [search, setSearch] = useState('');
  const { groups, entriesBySprint } = useMemo(() => {
    const entriesBySprint = new Map<string | null, Issue[]>();
    const matchingBySprint = new Map<string | null, Issue[]>();
    const term = search.toLowerCase();
    for (const issue of issueQuery.data ?? []) {
      if (!entriesBySprint.has(issue.sprintId)) entriesBySprint.set(issue.sprintId, []);
      entriesBySprint.get(issue.sprintId)!.push(issue);
      if (!term || `${issue.issueKey} ${issue.title}`.toLowerCase().includes(term)) {
        if (!matchingBySprint.has(issue.sprintId)) matchingBySprint.set(issue.sprintId, []);
        matchingBySprint.get(issue.sprintId)!.push(issue);
      }
    }
    const sprints = sprintQuery.data ?? [];
    const open = sprints.filter((sprint) => sprint.state !== 'completed');
    const closed = sprints.filter((sprint) => sprint.state === 'completed');
    const groups: DragGroup[] = [...open, null, ...closed].map((sprint) => ({ id: `sprint-${sprint?.id ?? 'backlog'}`, lane: 'all', title: sprint?.name ?? 'Backlog', sprint,
      disabled: sprint?.state === 'completed', issues: matchingBySprint.get(sprint?.id ?? null) ?? [],
    }));
    return { groups, entriesBySprint };
  }, [issueQuery.data, sprintQuery.data, search]);
  if (issueQuery.isPending || sprintQuery.isPending || memberQuery.isPending) return <div className="card"><Skeleton rows={8}/></div>;
  const error = issueQuery.error || sprintQuery.error || memberQuery.error;
  if (error) return <ErrorState error={error} retry={() => { void issueQuery.refetch(); void sprintQuery.refetch(); void memberQuery.refetch(); }}/>;
  const issues = issueQuery.data ?? [];
  const sprints = sprintQuery.data ?? [];
  const active = sprints.find((sprint) => sprint.state === 'active');
  return <section className="backlog-page"><div className="project-toolbar"><div className="input-with-icon"><Icon name="search"/><input aria-label="Filter backlog issues" placeholder="Search backlog…" value={search} onChange={(event) => setSearch(event.target.value)}/></div>{writable && <Button className="primary" icon="plus" onClick={() => setAction({ mode: 'create' })}>Create sprint</Button>}</div>
    <IssueDragWorkspace projectKey={project.key} groups={groups} members={memberQuery.data ?? []} writable={writable} mode="backlog">{(moving) => <div className="backlog-sections">{groups.map((group) => {
      const sprint = group.sprint;
      const entries = entriesBySprint.get(sprint?.id ?? null) ?? [];
      const points = entries.reduce((sum, issue) => sum + (issue.storyPoints ?? 0), 0);
      const done = entries.filter((issue) => issue.statusCategory === 'done');
      const heading = <div className="sprint-heading"><div><div className="sprint-title"><h3>{group.title}</h3>{sprint && <span className={`sprint-state ${sprint.state}`}>{humanize(sprint.state)}</span>}</div><div className="sprint-summary"><span>{entries.length} issues</span><span>·</span><span>{points} story points</span>{sprint && <><span>·</span><span>{sprintDates(sprint)}</span></>}</div>{sprint?.goal && <p className="sprint-goal">{sprint.goal}</p>}</div><div className="sprint-actions">{sprint && writable && sprint.state !== 'completed' && <><Button className="secondary compact" icon="edit" disabled={moving} onClick={() => setAction({ mode: 'edit', sprint })}>Edit</Button>{sprint.state === 'planned' ? <><Button className="secondary compact" disabled={moving || !!active} title={active ? 'Complete the active sprint first' : undefined} onClick={() => setAction({ mode: 'start', sprint })}>Start sprint</Button><Button className="quiet compact danger-text" icon="trash" onClick={() => setAction({ mode: 'delete', sprint })} disabled={moving}>Delete</Button></> : <Button className="primary compact" disabled={moving} onClick={() => setAction({ mode: 'complete', sprint })}>Complete sprint</Button>}</>}{sprint?.state === 'completed' && <Link className="text-link" to={`/projects/${project.key}/reports?sprint=${sprint.id}`}>View report <Icon name="arrow" size={14}/></Link>}{writable && sprint?.state !== 'completed' && <Button className="quiet compact" icon="plus" disabled={moving} onClick={() => createIssue({ projectKey: project.key, sprintId: sprint?.id ?? null })}>Add issue</Button>}</div></div>;
      const body = <IssueDropGroup group={group} members={memberQuery.data ?? []} disabled={!writable || moving} compact/>;
      return sprint?.state === 'completed' ? <details className="card sprint-section completed-sprint" key={group.id}><summary>{heading}</summary>{body}</details> : <div className="card sprint-section" key={group.id}>{heading}{sprint && entries.length > 0 && <div className="sprint-progress" title={`${done.length} of ${entries.length} issues done`}><span style={{ width: `${done.length / entries.length * 100}%` }}/></div>}{body}</div>;
    })}</div>}</IssueDragWorkspace>
    {!sprints.length && !issues.length && <EmptyState icon="layers" title="Plan your first sprint" text="Create a sprint or add an issue to the backlog."/>}{action && <SprintDialog action={action} projectKey={project.key} sprints={sprints} issues={issues} onClose={() => setAction(null)}/>}</section>;
}
