import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { useAuth } from './auth';
import { queries } from './queries';
import { IssueTable } from './issues-list';
import type { Category, Report } from './types';
import { Avatar, Button, EmptyState, ErrorState, Icon, IssueAnchor, Skeleton, dateLabel, historyField, timeLabel, type IconName } from './ui';
import { useWorkspace } from './workspace';

const categories: { key: Category; label: string; color: string }[] = [
  { key: 'todo', label: 'To do', color: 'var(--chart-todo)' },
  { key: 'in_progress', label: 'In progress', color: 'var(--chart-progress)' },
  { key: 'done', label: 'Done', color: 'var(--chart-done)' },
];

export function StatusChart({ report }: { report: Report }) {
  const groups = categories.map((category) => ({ ...category, count: report.byStatus.filter((status) => status.category === category.key).reduce((sum, status) => sum + status.count, 0) }));
  const total = groups.reduce((sum, item) => sum + item.count, 0);
  let position = 0;
  const gradient = total ? groups.map((group) => {
    const start = position;
    position += group.count / total * 100;
    return `${group.color} ${start}% ${position}%`;
  }).join(', ') : 'var(--surface-strong) 0% 100%';
  return <div className="status-chart"><div className="donut-chart" role="img" aria-label={groups.map((group) => `${group.label}: ${group.count}`).join(', ')} style={{ background: `conic-gradient(${gradient})` }}><div className="donut-center"><strong>{total}</strong><span>Issues</span></div></div><div className="chart-legend vertical">{groups.map((group) => <div key={group.key}><span className="legend-dot" style={{ background: group.color }}/><span>{group.label}</span><strong>{group.count}</strong></div>)}</div></div>;
}

export function ActivityChart({ series }: { series: Report['createdVsResolved'] }) {
  const max = Math.max(4, ...series.flatMap((point) => [point.created, point.resolved]));
  const ceiling = Math.ceil(max / 4) * 4;
  const plot = { x: 30, y: 12, width: 454, height: 142 };
  const getX = (index: number) => plot.x + plot.width * index / Math.max(1, series.length - 1);
  const getY = (value: number) => plot.y + plot.height * (1 - value / ceiling);
  const line = (field: 'created' | 'resolved') => series.map((point, index) => `${getX(index)},${getY(point[field])}`).join(' ');
  const ticks = [0, 1, 2, 3, 4];
  const dateTicks = [...new Set([0, Math.floor((series.length - 1) / 2), series.length - 1])];
  return <div className="line-chart"><div className="chart-legend horizontal"><span><i className="legend-dot created-dot"/>Created</span><span><i className="legend-dot resolved-dot"/>Resolved</span></div><svg viewBox="0 0 510 185" role="img" aria-label="Line chart of daily issues created and resolved">
    {ticks.map((tick) => <g key={tick}><line x1={plot.x} x2={plot.x + plot.width} y1={getY(tick * ceiling / 4)} y2={getY(tick * ceiling / 4)} className="chart-grid" strokeDasharray="3 4"/><text x="22" y={getY(tick * ceiling / 4) + 4} textAnchor="end" className="chart-label">{tick * ceiling / 4}</text></g>)}
    {series.length > 0 && <><polyline fill="none" stroke="var(--chart-created)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={line('created')}/><polyline fill="none" stroke="var(--chart-done)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={line('resolved')}/>{dateTicks.map((index) => <text key={index} x={getX(index)} y="177" textAnchor={index === 0 ? 'start' : index === series.length - 1 ? 'end' : 'middle'} className="chart-label">{dateLabel(series[index]?.date)}</text>)}</>}
  </svg></div>;
}

function StatCard({ icon, label, value, tone }: { icon: IconName; label: string; value: number; tone: string }) {
  return <div className="card stat-card"><span className={`stat-icon ${tone}`}><Icon name={icon} size={20}/></span><span className="stat-label">{label}</span><strong>{value}</strong></div>;
}

export function DashboardPage() {
  const user = useAuth().session!.user;
  const [days, setDays] = useState(30);
  const data = useQuery(queries.dashboard(days));
  const workspace = useWorkspace();
  const today = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date());
  const name = user.name.trim().split(/\s+/)[0];
  return <div className="page dashboard-page"><header className="page-heading"><div><div className="page-context"><Icon name="calendar" size={15}/>{today}</div><h1>Welcome, {name}</h1><p>Here’s what’s happening across your projects.</p></div><Button className="secondary" icon="projects" onClick={workspace.createProject}>New project</Button></header>
    {data.isPending ? <><div className="stats-grid">{Array.from({ length: 4 }, (_, index) => <div className="card" key={index}><Skeleton rows={3}/></div>)}</div><div className="card"><Skeleton rows={6}/></div></> : data.isError ? <ErrorState error={data.error} retry={() => void data.refetch()}/> : <>
      <div className="stats-grid"><StatCard icon="layers" label="Total issues" value={data.data.byStatus.reduce((sum, item) => sum + item.count, 0)} tone="jade"/><StatCard icon="clock" label="In progress" value={data.data.byStatus.filter((item) => item.category === 'in_progress').reduce((sum, item) => sum + item.count, 0)} tone="ochre"/><StatCard icon="check" label="Completed" value={data.data.byStatus.filter((item) => item.category === 'done').reduce((sum, item) => sum + item.count, 0)} tone="blue"/><StatCard icon="user" label="Assigned to me" value={data.data.byAssignee.find((item) => item.userId === user.id)?.count ?? 0} tone="violet"/></div>
      <section className="dashboard-charts"><div className="card chart-card"><div className="card-heading"><div><h2>Issues by status</h2><p>Current distribution</p></div><Icon name="target" size={20} className="muted"/></div><StatusChart report={data.data}/></div>
        <div className="card chart-card"><div className="card-heading"><div><h2>Created vs. resolved</h2><p>Issue throughput over time</p></div><select aria-label="Chart date range" value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></div><ActivityChart series={data.data.createdVsResolved}/></div></section>
      <section className="dashboard-bottom"><div className="card"><div className="card-heading"><div><h2>Assigned to me</h2><p>Your open issues</p></div><Link className="text-link" to={`/search?assignee=${user.id}`}>View my issues <Icon name="arrow" size={14}/></Link></div><IssueTable issues={data.data.myOpenIssues} compact emptyTitle="You’re all caught up"/></div><div className="card"><div className="card-heading"><div><h2>Recent activity</h2><p>Updates across your workspace</p></div></div>{data.data.recentActivity.length ? <ul className="activity-list">{data.data.recentActivity.slice(0, 7).map((event) => <li key={event.id}><Avatar name={event.userName} size="small"/><div><span><strong>{event.userName || 'Former user'}</strong> {event.field === 'created' ? 'created' : `updated ${historyField(event.field)}`} {event.issueKey && <IssueAnchor issueKey={event.issueKey} className="text-link"/>}</span><small>{timeLabel(event.createdAt)}</small></div></li>)}</ul> : <EmptyState icon="clock" title="No activity yet" text="Updates to your issues will appear here."/>}</div></section>
      <div className="card recently-viewed"><div className="card-heading"><div><h2>Recently viewed</h2><p>Jump back into your work</p></div></div><IssueTable issues={data.data.recentlyViewed.slice(0, 5)} compact emptyTitle="No recently viewed issues"/></div>
    </>}
  </div>;
}
