import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ActivityChart, StatusChart } from './dashboard';
import { IssueTable } from './issues-list';
import { projectIssueQuery, queries } from './queries';
import type { Issue, Sprint } from './types';
import { Avatar, Button, EmptyState, ErrorState, Icon, IconButton, IssueAnchor, Skeleton, dateLabel, historyField, timeLabel } from './ui';
import { useProjectWorkspace } from './workspace';

export function SummaryPage() {
  const { project } = useProjectWorkspace();
  const [days, setDays] = useState(30);
  const overview = useQuery(queries.dashboard(days, project.key));
  const sprints = useQuery(queries.sprints(project.key));
  if (overview.isPending || sprints.isPending) return <Skeleton rows={8}/>;
  if (overview.isError || sprints.isError) return <ErrorState error={overview.error || sprints.error} retry={() => { void overview.refetch(); void sprints.refetch(); }}/>;
  const data = overview.data;
  const total = data.byStatus.reduce((sum, status) => sum + status.count, 0);
  const completed = data.byStatus.filter(status => status.category === 'done').reduce((sum, status) => sum + status.count, 0);
  const progress = data.byStatus.filter(status => status.category === 'in_progress').reduce((sum, status) => sum + status.count, 0);
  const active = sprints.data.find(sprint => sprint.state === 'active');
  return <section className="project-summary"><div className="stats-grid">{[
    { name: 'Total issues', value: total }, { name: 'In progress', value: progress }, { name: 'Completed', value: completed }, { name: 'To do', value: total-completed-progress },
  ].map(stat => <div className="card stat-card" key={stat.name}><span className="stat-label">{stat.name}</span><strong>{stat.value}</strong></div>)}</div>
    <div className="dashboard-charts"><div className="card chart-card"><div className="card-heading"><div><h2>Work by status</h2><p>Current project distribution</p></div></div><StatusChart report={data}/></div><div className="card chart-card"><div className="card-heading"><div><h2>Created vs. resolved</h2><p>Project activity over time</p></div><select aria-label="Summary date range" value={days} onChange={event=>setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></div><ActivityChart series={data.createdVsResolved}/></div></div>
    <div className="dashboard-bottom"><div className="card"><div className="card-heading"><div><h2>Active sprint</h2><p>Delivery progress</p></div><Link className="text-link" to={`/projects/${project.key}/active-sprints`}>View sprint <Icon name="arrow" size={14}/></Link></div>{active ? <div className="summary-sprint"><h3>{active.name}</h3><p>{active.goal || 'Sprint in progress'}</p><div className="progress-track" role="progressbar" aria-label="Completed sprint points" aria-valuenow={active.scopePoints ? Math.round((active.scopePoints-active.remainingPoints)/active.scopePoints*100) : 0} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${active.scopePoints ? Math.max(0,(active.scopePoints-active.remainingPoints)/active.scopePoints*100) : 0}%` }}/></div><small>{active.remainingPoints} of {active.scopePoints} points remaining · {dateLabel(active.endDate)}</small></div> : <EmptyState icon="calendar" title="No active sprint" action={<Link className="button secondary compact" to={`/projects/${project.key}/backlog`}>Open backlog</Link>}/>}</div><div className="card"><div className="card-heading"><div><h2>Recent activity</h2><p>Updates in {project.key}</p></div></div>{data.recentActivity.length ? <ul className="activity-list">{data.recentActivity.slice(0, 7).map(event => <li key={event.id}><Avatar name={event.userName} size="small"/><div><span><strong>{event.userName || 'Former user'}</strong> {event.field === 'created' ? 'created' : `updated ${historyField(event.field)}`} {event.issueKey && <IssueAnchor issueKey={event.issueKey} className="text-link"/>}</span><small>{timeLabel(event.createdAt)}</small></div></li>)}</ul> : <EmptyState icon="clock" title="No project activity"/>}</div></div>
    <div className="card"><div className="card-heading"><div><h2>Assigned to me</h2><p>Open issues in this project</p></div><Link className="text-link" to={`/projects/${project.key}/issues`}>View list <Icon name="arrow" size={14}/></Link></div><IssueTable issues={data.myOpenIssues} compact emptyTitle="No open issues assigned to you"/></div>
  </section>;
}

const dayMs = 86400000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / dayMs;
const dayString = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
const today = () => { const date = new Date(); return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()) / dayMs; };
const weekStart = (day: number) => day - (new Date(day * dayMs).getUTCDay() + 6) % 7;
const monthStart = (day: number, offset = 0) => { const date = new Date(day * dayMs); return Date.UTC(date.getUTCFullYear(), date.getUTCMonth()+offset, 1)/dayMs; };
const monthTitle = (day: number) => new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day * dayMs));

function CalendarWeek({ start, month, todayDay, issues, sprints }: { start: number; month: number; todayDay: number; issues: Issue[]; sprints: Sprint[] }) {
  const end = start + 6;
  const scheduled = sprints.filter(sprint => sprint.startDate && sprint.endDate && dayNumber(sprint.startDate) <= end && dayNumber(sprint.endDate) >= start);
  return <div className="calendar-week"><div className="calendar-day-numbers">{Array.from({length:7},(_,index)=>{ const day=start+index; return <div key={day} className={`${monthStart(day)!==month ? 'outside-month' : ''} ${day===todayDay ? 'calendar-today' : ''}`}><span aria-label={dayString(day)}>{new Date(day*dayMs).getUTCDate()}</span></div>; })}</div>
    {!!scheduled.length && <div className="calendar-sprint-lanes">{scheduled.map(sprint => <div className="calendar-sprint-row" key={sprint.id}><div className={`calendar-sprint ${sprint.state}`} style={{ gridColumn: `${Math.max(start,dayNumber(sprint.startDate!))-start+1} / ${Math.min(end,dayNumber(sprint.endDate!))-start+2}` }} title={`${sprint.name}, ${sprint.startDate} – ${sprint.endDate}`}><Icon name="layers" size={13}/>{sprint.name}</div></div>)}</div>}
    <div className="calendar-event-grid">{Array.from({ length:7 },(_,index)=>{ const date=dayString(start+index); const entries=issues.filter(issue=>issue.dueDate===date || issue.startDate===date); return <div className="calendar-event-day" key={date}>{entries.map(issue=><IssueAnchor key={issue.id} issueKey={issue.issueKey} className={`calendar-event ${issue.statusCategory}`}><span>{issue.dueDate===date ? 'Due' : 'Start'} · {issue.issueKey}</span><strong>{issue.title}</strong></IssueAnchor>)}</div>; })}</div>
  </div>;
}

export function CalendarPage() {
  const {project}=useProjectWorkspace();
  const issues=useQuery(projectIssueQuery(project.key)); const sprints=useQuery(queries.sprints(project.key)); const members=useQuery(queries.members(project.key));
  const [cursor,setCursor]=useState(today); const [mode,setMode]=useState<'month'|'week'>('month'); const [search,setSearch]=useState(''); const [assignee,setAssignee]=useState('');
  const month=monthStart(cursor), start=weekStart(mode==='month'?month:cursor), days=mode==='month'?Math.ceil((monthStart(cursor,1)-start)/7)*7:7;
  if(issues.isPending||sprints.isPending||members.isPending)return <Skeleton rows={8}/>;
  if(issues.isError||sprints.isError||members.isError)return <ErrorState error={issues.error||sprints.error||members.error} retry={()=>{void issues.refetch();void sprints.refetch();void members.refetch();}}/>;
  const term=search.trim().toLowerCase();
  const filtered=issues.data.filter(issue=>(!term||`${issue.issueKey} ${issue.title}`.toLowerCase().includes(term))&&(!assignee||(assignee==='unassigned'?!issue.assigneeId:issue.assigneeId===assignee)));
  const scheduled=sprints.data.filter(sprint=>!term||sprint.name.toLowerCase().includes(term));
  return <section><div className="calendar-toolbar"><div className="input-with-icon"><Icon name="search"/><input aria-label="Search calendar" placeholder="Search calendar…" value={search} onChange={event=>setSearch(event.target.value)}/></div><select aria-label="Calendar assignee" value={assignee} onChange={event=>setAssignee(event.target.value)}><option value="">All assignees</option><option value="unassigned">Unassigned</option>{members.data.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</select><div className="calendar-navigation"><Button className="secondary compact" onClick={()=>setCursor(today())}>Today</Button><IconButton icon="back" label="Previous period" onClick={()=>setCursor(day=>mode==='month'?monthStart(day,-1):day-7)}/><strong>{mode==='month'?monthTitle(cursor):`${dateLabel(dayString(start))} – ${dateLabel(dayString(start+6))}`}</strong><IconButton icon="arrow" label="Next period" onClick={()=>setCursor(day=>mode==='month'?monthStart(day,1):day+7)}/><select aria-label="Calendar view" value={mode} onChange={event=>setMode(event.target.value as 'month'|'week')}><option value="month">Month</option><option value="week">Week</option></select></div></div>
    <div className="card calendar-scroll"><div className="calendar-inner"><div className="calendar-day-numbers calendar-weekdays">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><div key={day}>{day}</div>)}</div>{Array.from({length:days/7},(_,index)=><CalendarWeek key={start+index*7} start={start+index*7} month={month} todayDay={today()} issues={filtered} sprints={scheduled}/>)}</div></div>
  </section>;
}
