import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { ActivityChart, StatusChart } from './dashboard';
import { projectIssueQuery, queries } from './queries';
import type { Burndown, Velocity } from './types';
import { EmptyState, ErrorState, Icon, IssueAnchor, Skeleton, StatusBadge, dateLabel } from './ui';
import { useProjectWorkspace } from './workspace';

const dayMs = 86400000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / dayMs;
const dayString = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);

export function TimelinePage() {
  const { project } = useProjectWorkspace();
  const issues = useQuery(projectIssueQuery(project.key));
  const epics = (issues.data ?? []).filter((issue) => issue.typeKind === 'epic');
  const today = dayNumber(new Date().toISOString().slice(0, 10));
  const dates = epics.flatMap((epic) => [epic.startDate, epic.dueDate].filter((date): date is string => !!date).map(dayNumber));
  const start = Math.min(today - 7, ...dates) - 2;
  const end = Math.max(today + 14, ...dates) + 2;
  const duration = Math.max(1, end - start);
  const ticks = Array.from({ length: 6 }, (_, index) => Math.round(start + duration * index / 5));
  if (issues.isPending) return <div className="card"><Skeleton rows={6}/></div>;
  if (issues.isError) return <ErrorState error={issues.error} retry={() => void issues.refetch()}/>;
  return <section className="timeline-page"><div className="section-intro"><h2>Epic timeline</h2><p>Track planned epic dates across the project.</p></div>{epics.length ? <div className="card timeline-scroll"><div className="timeline-inner"><div className="timeline-header"><strong>Epic</strong><div className="timeline-axis">{ticks.map((tick, index) => <span key={tick} style={{ left: `${(tick - start) / duration * 100}%`, transform: index === 0 ? 'none' : index === ticks.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)' }}>{dateLabel(dayString(tick))}</span>)}</div></div>{epics.map((epic) => {
    const scheduled = epic.startDate && epic.dueDate;
    const from = scheduled ? (dayNumber(epic.startDate!) - start) / duration * 100 : 0;
    const length = scheduled ? Math.max((dayNumber(epic.dueDate!) - dayNumber(epic.startDate!)) / duration * 100, 1) : 0;
    const children = (issues.data ?? []).filter((issue) => issue.parentId === epic.id);
    return <div className="timeline-row" key={epic.id}><div className="timeline-epic"><IssueAnchor issueKey={epic.issueKey}><small>{epic.issueKey}</small><strong>{epic.title}</strong></IssueAnchor><StatusBadge status={epic.statusName} category={epic.statusCategory}/><small>{children.filter((child) => child.statusCategory === 'done').length}/{children.length} children done</small></div><div className="timeline-track"><span className="timeline-today" style={{ left: `${(today - start) / duration * 100}%` }}/>{scheduled ? <IssueAnchor className={`timeline-bar ${epic.statusCategory}`} issueKey={epic.issueKey}><span style={{ left: `${from}%`, width: `${length}%` }} title={`${dateLabel(epic.startDate)} – ${dateLabel(epic.dueDate)}`}>{dateLabel(epic.startDate)} – {dateLabel(epic.dueDate)}</span></IssueAnchor> : <IssueAnchor className="timeline-unscheduled" issueKey={epic.issueKey}>Set start and due dates <Icon name="edit" size={13}/></IssueAnchor>}</div></div>;
  })}</div></div> : <div className="card"><EmptyState icon="calendar" title="No epics yet" text="Create an epic and set its dates to see it on the timeline."/></div>}</section>;
}

function VelocityChart({ data }: { data: Velocity[] }) {
  if (!data.length) return <EmptyState icon="target" title="No completed sprints" text="Complete a sprint to see its velocity."/>;
  const max = Math.max(1, ...data.flatMap((sprint) => [sprint.committedPoints, sprint.completedPoints]));
  return <div className="velocity-chart"><div className="chart-legend horizontal"><span><i className="legend-dot created-dot"/>Committed</span><span><i className="legend-dot resolved-dot"/>Completed</span></div><div className="velocity-groups" role="img" aria-label={data.map((sprint) => `${sprint.name}: ${sprint.committedPoints} committed, ${sprint.completedPoints} completed`).join('; ')}>{data.map((sprint) => <div className="velocity-group" key={sprint.id}><div className="velocity-bars"><div className="velocity-bar committed" style={{ height: `${sprint.committedPoints / max * 100}%` }}><span>{sprint.committedPoints}</span></div><div className="velocity-bar completed" style={{ height: `${sprint.completedPoints / max * 100}%` }}><span>{sprint.completedPoints}</span></div></div><small title={sprint.name}>{sprint.name}</small></div>)}</div></div>;
}

function BurndownChart({ data }: { data: Burndown }) {
  if (!data.points.length) return <EmptyState icon="clock" title="Sprint has no burndown data" text="Start the sprint to record daily remaining points."/>;
  const points = data.points;
  const max = Math.ceil(Math.max(4, ...points.flatMap((point) => [point.scopePoints, point.remainingPoints, point.idealRemainingPoints ?? 0])) / 4) * 4;
  const x = (index: number) => 37 + index / Math.max(1, points.length - 1) * 485;
  const y = (value: number) => 12 + 150 * (1 - value / max);
  const path = (field: 'scopePoints' | 'remainingPoints' | 'idealRemainingPoints') => points.flatMap((point, index) => point[field] === null ? [] : [`${x(index)},${y(point[field]!)}`]).join(' ');
  return <div className="burndown-chart"><div className="chart-legend horizontal"><span><i className="legend-dot created-dot"/>Scope</span><span><i className="legend-dot resolved-dot"/>Remaining</span><span><i className="legend-dot" style={{ background: 'var(--chart-progress)' }}/>Ideal</span></div><svg viewBox="0 0 540 190" role="img" aria-label="Daily sprint scope, remaining story points, and ideal burndown"><title>Daily sprint burndown</title>{[0, 1, 2, 3, 4].map((i) => <g key={i}><line x1="37" x2="522" y1={y(max * i / 4)} y2={y(max * i / 4)} className="chart-grid" strokeDasharray="3 4"/><text x="29" y={y(max * i / 4) + 4} textAnchor="end" className="chart-label">{max * i / 4}</text></g>)}<polyline fill="none" stroke="var(--chart-created)" strokeWidth="2.5" strokeLinejoin="round" points={path('scopePoints')}/><polyline fill="none" stroke="var(--chart-done)" strokeWidth="2.7" strokeLinejoin="round" points={path('remainingPoints')}/><polyline fill="none" stroke="var(--chart-progress)" strokeWidth="2" strokeDasharray="5 5" points={path('idealRemainingPoints')}/>{points.length === 1 && <circle cx={x(0)} cy={y(points[0].remainingPoints)} r="3.5" fill="var(--chart-done)"/>}{[...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])].map((i) => <text key={i} x={x(i)} y="184" className="chart-label" textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}>{dateLabel(points[i].date)}</text>)}</svg><div className="report-numbers"><span>Committed <strong>{data.sprint.committedPoints ?? '—'}</strong></span><span>Remaining <strong>{points.at(-1)?.remainingPoints ?? 0}</strong></span><span>Completed <strong>{data.sprint.completedPoints ?? '—'}</strong></span></div></div>;
}

export function ReportsPage() {
  const { project } = useProjectWorkspace(); const [params, setParams] = useSearchParams(); const [days, setDays] = useState(30);
  const report = useQuery(queries.report(project.key, days)); const velocity = useQuery(queries.velocity(project.key)); const sprints = useQuery(queries.sprints(project.key));
  const selected = params.get('sprint') ?? sprints.data?.find((sprint) => sprint.state === 'active')?.id ?? sprints.data?.find((sprint) => sprint.state === 'completed')?.id ?? sprints.data?.[0]?.id ?? '';
  const burndown = useQuery(queries.burndown(project.key, selected));
  return <section className="reports-page"><div className="section-intro"><h2>Project reports</h2><p>Track sprint delivery and issue progress.</p></div><div className="report-grid"><div className="card chart-card"><div className="card-heading"><div><h2>Burndown</h2><p>Remaining story points by day</p></div><select aria-label="Burndown sprint" value={selected} onChange={(event) => { const next = new URLSearchParams(params); next.set('sprint', event.target.value); setParams(next); }}><option value="">Choose sprint</option>{sprints.data?.map((sprint) => <option value={sprint.id} key={sprint.id}>{sprint.name}</option>)}</select></div>{sprints.isError ? <ErrorState error={sprints.error} retry={() => void sprints.refetch()}/> : !selected ? <EmptyState icon="clock" title="No sprints yet"/> : burndown.isPending ? <Skeleton/> : burndown.isError ? <ErrorState error={burndown.error} retry={() => void burndown.refetch()}/> : <BurndownChart data={burndown.data}/>}</div>
    <div className="card chart-card"><div className="card-heading"><div><h2>Velocity</h2><p>Committed and completed points by sprint</p></div></div>{velocity.isPending ? <Skeleton/> : velocity.isError ? <ErrorState error={velocity.error} retry={() => void velocity.refetch()}/> : <VelocityChart data={velocity.data}/>}</div>
    <div className="card chart-card"><div className="card-heading"><div><h2>Issues by status</h2><p>Current distribution</p></div></div>{report.isPending ? <Skeleton/> : report.isError ? <ErrorState error={report.error} retry={() => void report.refetch()}/> : <><StatusChart report={report.data}/><div className="status-breakdown">{report.data.byStatus.map((status) => <div key={status.statusId}><StatusBadge status={status.name} category={status.category}/><strong>{status.count}</strong></div>)}</div></>}</div><div className="card chart-card"><div className="card-heading"><div><h2>Created vs. resolved</h2><p>Daily issue throughput</p></div><select aria-label="Report date range" value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></div>{report.isPending ? <Skeleton/> : report.isError ? <ErrorState error={report.error} retry={() => void report.refetch()}/> : <ActivityChart series={report.data.createdVsResolved}/>}</div></div></section>;
}
