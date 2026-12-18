import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useAuth } from './auth';
import { IssueDragWorkspace, IssueDropGroup, type DragGroup } from './issue-dnd';
import { projectIssueQuery, queries } from './queries';
import { SettingsEditor, type Editor } from './project-editor';
import type { Issue, IssueType, Member, Priority, Sprint, Workflow } from './types';
import { Button, EmptyState, ErrorState, Icon, Skeleton, dateLabel, priorities } from './ui';
import { useProjectWorkspace } from './workspace';

type Swimlanes = 'none' | 'assignee' | 'epic';
type BoardFilters = { q: string; assignee: string; priority: string; type: string; sprint: string };
const initialFilters: BoardFilters = { q: '', assignee: '', priority: '', type: '', sprint: '' };

function epicFor(issue: Issue, byId: Map<string, Issue>) {
  if (issue.typeKind === 'epic') return issue;
  const parent = issue.parentId ? byId.get(issue.parentId) : undefined;
  return parent?.typeKind === 'epic' ? parent : parent?.parentId ? byId.get(parent.parentId) : undefined;
}

function BoardToolbar({ filters, setFilters, members, types, sprints, swimlanes, setSwimlanes, userId, workflows, workflowId, setWorkflow, activeSprintOnly }: {
  filters: BoardFilters; setFilters: (filters: BoardFilters) => void; members: Member[]; types: IssueType[]; sprints: Sprint[];
  swimlanes: Swimlanes; setSwimlanes: (lanes: Swimlanes) => void; userId: string; workflows: Workflow[]; workflowId: string; setWorkflow: (id: string) => void;
  activeSprintOnly?: boolean;
}) {
  const field = (name: keyof BoardFilters, value: string) => setFilters({ ...filters, [name]: value });
  return <div className="board-toolbar"><div className="input-with-icon"><Icon name="search"/><input value={filters.q} aria-label="Filter board issues" placeholder="Filter issues…" onChange={(event) => field('q', event.target.value)}/></div><div className="board-quick-filters">
    {workflows.length > 1 && <select aria-label="Board workflow" value={workflowId} onChange={(event) => setWorkflow(event.target.value)}>{workflows.map((workflow) => <option value={workflow.id} key={workflow.id}>{workflow.name}</option>)}</select>}
    <select aria-label="Filter board assignee" value={filters.assignee} onChange={(event) => field('assignee', event.target.value)}><option value="">All assignees</option><option value="unassigned">Unassigned</option>{members.map((member) => <option value={member.id} key={member.id}>{member.id === userId ? `${member.name} (me)` : member.name}</option>)}</select>
    <select aria-label="Filter board priority" value={filters.priority} onChange={(event) => field('priority', event.target.value)}><option value="">All priorities</option>{priorities.map((priority: Priority) => <option value={priority} key={priority}>{priority[0].toUpperCase() + priority.slice(1)}</option>)}</select>
    <select aria-label="Filter board issue type" value={filters.type} onChange={(event) => field('type', event.target.value)}><option value="">All types</option>{types.map((type) => <option value={type.id} key={type.id}>{type.name}</option>)}</select>
    {!activeSprintOnly && <select aria-label="Filter board sprint" value={filters.sprint} onChange={(event) => field('sprint', event.target.value)}><option value="">All sprints</option><option value="backlog">Backlog</option>{sprints.map((sprint) => <option value={sprint.id} key={sprint.id}>{sprint.name}</option>)}</select>}
    <select aria-label="Swimlanes" value={swimlanes} onChange={(event) => setSwimlanes(event.target.value as Swimlanes)}><option value="none">No swimlanes</option><option value="assignee">By assignee</option><option value="epic">By epic</option></select>
    {Object.values(filters).some(Boolean) && <Button className="quiet compact" onClick={() => setFilters(initialFilters)}>Clear filters</Button>}
  </div></div>;
}

export function BoardPage({ activeSprintOnly = false }: { activeSprintOnly?: boolean } = {}) {
  const { project, writable, admin, createIssue } = useProjectWorkspace();
  const user = useAuth().session!.user;
  const issues = useQuery(projectIssueQuery(project.key));
  const settings = useQuery(queries.settings(project.key));
  const members = useQuery(queries.members(project.key));
  const sprints = useQuery(queries.sprints(project.key));
  const activeSprint = sprints.data?.find(sprint => sprint.state === 'active');
  const [filters, setFilters] = useState<BoardFilters>(initialFilters);
  const [swimlanes, setSwimlanes] = useState<Swimlanes>('none');
  const [workflowId, setWorkflowId] = useState('');
  const [editor, setEditor] = useState<Extract<Editor, { kind: 'status' }> | null>(null);
  const [revealColumn, setRevealColumn] = useState(false);
  const boardScroll = useRef<HTMLDivElement>(null);
  const canEditColumns = admin && writable;
  const workflow = settings.data?.workflows.find((item) => item.id === workflowId) ?? settings.data?.workflows.find((item) => item.isDefault) ?? settings.data?.workflows[0];
  useEffect(() => {
    if (!revealColumn || !boardScroll.current) return;
    boardScroll.current.scrollLeft = boardScroll.current.scrollWidth;
    setRevealColumn(false);
  }, [revealColumn]);
  const { filtered, lanes, statuses, groups, counts, laneGroups } = useMemo(() => {
    const allIssues = issues.data ?? [];
    const byId = new Map(allIssues.map((issue) => [issue.id, issue]));
    const term = filters.q.toLowerCase();
    const filtered = allIssues.filter((issue) => issue.workflowId === workflow?.id &&
      (!term || `${issue.issueKey} ${issue.title} ${issue.description}`.toLowerCase().includes(term)) &&
      (!filters.assignee || (filters.assignee === 'unassigned' ? !issue.assigneeId : issue.assigneeId === filters.assignee)) &&
      (!filters.priority || issue.priority === filters.priority) && (!filters.type || issue.typeId === filters.type) &&
      (activeSprintOnly ? issue.sprintId === activeSprint?.id : !filters.sprint || (filters.sprint === 'backlog' ? !issue.sprintId : issue.sprintId === filters.sprint)));
    const lanes = new Map<string, { title: string; issues: Issue[] }>();
    if (swimlanes === 'none') lanes.set('all', { title: 'All issues', issues: filtered });
    else {
      for (const issue of filtered) {
        const epic = swimlanes === 'epic' ? epicFor(issue, byId) : undefined;
        const id = swimlanes === 'assignee' ? issue.assigneeId ?? 'unassigned' : epic?.id ?? 'none';
        const title = swimlanes === 'assignee' ? issue.assigneeName ?? 'Unassigned' : epic ? `${epic.issueKey} · ${epic.title}` : 'No epic';
        if (!lanes.has(id)) lanes.set(id, { title, issues: [] });
        lanes.get(id)!.issues.push(issue);
      }
      if (!lanes.size) lanes.set('empty', { title: 'No matching issues', issues: [] });
    }
    const statuses = workflow?.statuses ?? [];
    const counts = new Map<string, number>();
    const laneGroups = new Map<string, DragGroup[]>();
    for (const [lane, value] of lanes) {
      const columns = new Map<string, Issue[]>();
      for (const issue of value.issues) {
        if (!columns.has(issue.statusId)) columns.set(issue.statusId, []);
        columns.get(issue.statusId)!.push(issue);
        counts.set(issue.statusId, (counts.get(issue.statusId) ?? 0) + 1);
      }
      laneGroups.set(lane, statuses.map((status) => ({ id: `column-${lane}-${status.id}`, title: status.name, lane, status, issues: columns.get(status.id) ?? [] })));
    }
    return { filtered, lanes, statuses, groups: [...laneGroups.values()].flat(), counts, laneGroups };
  }, [issues.data, workflow, filters, swimlanes, activeSprintOnly, activeSprint?.id]);
  const loading = issues.isPending || settings.isPending || members.isPending || sprints.isPending;
  const error = issues.error || settings.error || members.error || sprints.error;
  if (loading) return <div className="card"><Skeleton rows={7}/></div>;
  if (error) return <ErrorState error={error} retry={() => { void issues.refetch(); void settings.refetch(); void members.refetch(); void sprints.refetch(); }}/>;
  if (!workflow) return <EmptyState title="No workflow configured"/>;
  if (activeSprintOnly && !activeSprint) return <div className="card"><EmptyState icon="calendar" title="No active sprint" text="Start a planned sprint from the backlog to see its work here." action={<Link className="button primary" to={`/projects/${project.key}/backlog`}>Open backlog</Link>}/></div>;
  const columns = { gridTemplateColumns: `repeat(${statuses.length}, minmax(236px, 1fr))` };
  return <section className="board-page">{activeSprintOnly && activeSprint && <div className="card active-sprint-banner"><div><span className="sprint-state active">Active sprint</span><h2>{activeSprint.name}</h2><p>{dateLabel(activeSprint.startDate)} – {dateLabel(activeSprint.endDate)} · {activeSprint.scopePoints} points · {activeSprint.remainingPoints} remaining</p>{activeSprint.goal && <p>{activeSprint.goal}</p>}</div><Link className="button secondary compact" to={`/projects/${project.key}/backlog`}>Manage sprint</Link></div>}<BoardToolbar filters={filters} setFilters={setFilters} members={members.data ?? []} types={settings.data!.issueTypes} sprints={sprints.data ?? []} swimlanes={swimlanes} setSwimlanes={setSwimlanes} userId={user.id} workflows={settings.data!.workflows} workflowId={workflow.id} setWorkflow={setWorkflowId} activeSprintOnly={activeSprintOnly}/>
    <div className="board-caption"><span>{filtered.length} {filtered.length === 1 ? 'issue' : 'issues'} · {statuses.length} columns</span><div className="board-caption-actions">
      {writable && <small>{swimlanes === 'none' ? 'Drag cards to move or reorder issues.' : 'Drag cards between columns in the same swimlane.'}</small>}
      {canEditColumns && <Button className="secondary compact" icon="plus" onClick={() => setEditor({ kind: 'status', workflow })}>Add column</Button>}
    </div></div>
    <IssueDragWorkspace projectKey={project.key} groups={groups} members={members.data ?? []} writable={writable} mode="board">{(moving) => <div className="board-scroll" ref={boardScroll}><div className="board-inner" style={{ minWidth: statuses.length * 248 }}><div className="board-columns" style={columns}>{statuses.map((status) => <div className="board-column-header" key={status.id}>
      <span className={`column-marker ${status.category}`}/>
      {canEditColumns ? <button type="button" className="board-column-name" aria-label={`Edit column ${status.name}`} title={`Edit column ${status.name}`} disabled={moving} onClick={() => setEditor({ kind: 'status', workflow, item: status })}><strong>{status.name}</strong><Icon name="edit" size={13}/></button> : <strong title={status.name}>{status.name}</strong>}
      <span className="board-count" title={status.category === 'in_progress' ? 'Work in progress' : 'Issue count'}>{counts.get(status.id) ?? 0}</span>{writable && <button type="button" className="board-add" title={`Add issue to ${status.name}`} aria-label={`Add issue to ${status.name}`} onClick={() => createIssue({ projectKey: project.key, statusId: status.id, ...(activeSprintOnly && { sprintId: activeSprint?.id }) })}><Icon name="plus" size={17}/></button>}
    </div>)}</div>
      {[...lanes.entries()].map(([lane, value]) => <div className="board-lane" key={lane}>{swimlanes !== 'none' && <div className="lane-heading"><strong>{value.title}</strong><span>{value.issues.length}</span></div>}<div className="board-columns" style={columns}>{(laneGroups.get(lane) ?? []).map((group) => <div className="board-column" key={group.id}>{swimlanes !== 'none' && <div className="lane-count">{group.issues.length} issues</div>}<IssueDropGroup group={group} members={members.data ?? []} disabled={!writable || moving}/></div>)}</div></div>)}
    </div></div>}</IssueDragWorkspace>
    {editor && canEditColumns && <SettingsEditor keyValue={project.key} editor={editor} column close={() => setEditor(null)} onSaved={() => { if (!editor.item) setRevealColumn(true); }}/>}
  </section>;
}
