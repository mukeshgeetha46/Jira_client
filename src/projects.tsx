import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, Outlet, matchPath, useLocation, useParams } from 'react-router';
import { queries } from './queries';
import { useAuth } from './auth';
import { Button, EmptyState, ErrorState, Icon, ProjectMark, Skeleton, dateLabel, humanize } from './ui';
import { useWorkspace } from './workspace';

export function ProjectsPage() {
  const projects = useQuery(queries.projects());
  const workspace = useWorkspace();
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const visible = projects.data?.filter((project) => (showArchived || !project.isArchived) && `${project.name} ${project.key}`.toLowerCase().includes(search.toLowerCase()));
  return <div className="page"><header className="page-heading"><div><h1>Projects</h1><p>Organize work, teams, and issue tracking.</p></div><Button className="primary" icon="plus" onClick={workspace.createProject}>Create project</Button></header>
    <div className="project-toolbar"><div className="input-with-icon"><Icon name="search"/><input aria-label="Search projects" placeholder="Find a project…" value={search} onChange={(event) => setSearch(event.target.value)}/></div><label className="check-label"><input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)}/> Show archived</label></div>
    {projects.isPending ? <div className="card"><Skeleton rows={5}/></div> : projects.isError ? <ErrorState error={projects.error} retry={() => void projects.refetch()}/> : visible?.length ? <div className="project-grid">{visible.map((project) => <Link to={`/projects/${project.key}`} className="card project-card" key={project.id}><div className="project-card-top"><ProjectMark projectKey={project.key} size="large"/><span className="tag">{project.isArchived ? 'Archived' : humanize(project.role || 'admin')}</span></div><span className="project-key">{project.key}</span><h2>{project.name}</h2><p>{project.description || 'No project description.'}</p><div className="project-card-footer"><span>Created {dateLabel(project.createdAt)}</span><span className="text-link">View project <Icon name="arrow" size={15}/></span></div></Link>)}</div> : <div className="card"><EmptyState icon="projects" title={search ? 'No matching projects' : 'No projects yet'} text={search ? 'Try entering a different project name or key.' : 'Create your first project to organize your work.'} action={!search && <Button className="primary" icon="plus" onClick={workspace.createProject}>Create project</Button>}/></div>}
  </div>;
}

const projectTabs = [
  { segment: 'summary', label: 'Summary', icon: 'dashboard' }, { segment: '', label: 'Board', icon: 'layers' },
  { segment: 'timeline', label: 'Timeline', icon: 'clock' }, { segment: 'backlog', label: 'Backlog', icon: 'list' },
  { segment: 'active-sprints', label: 'Active sprints', icon: 'dashboard' }, { segment: 'calendar', label: 'Calendar', icon: 'calendar' },
  { segment: 'reports', label: 'Reports', icon: 'target' }, { segment: 'issues', label: 'List', icon: 'list' },
  { segment: 'forms', label: 'Forms', icon: 'file' }, { segment: 'goals', label: 'Goals', icon: 'target' },
  { segment: 'components', label: 'Components', icon: 'layers' }, { segment: 'attachments', label: 'Attachments', icon: 'link' },
  { segment: 'settings', label: 'Settings', icon: 'settings' },
] as const;

function ProjectNavigation({ projectKey, admin }: { projectKey: string; admin: boolean }) {
  const location = useLocation();
  const root = `/projects/${projectKey}`;
  const tabs = admin ? projectTabs : projectTabs.filter(tab => tab.segment !== 'settings');
  const [visibleCount, setVisibleCount] = useState(tabs.length);
  const navigation = useRef<HTMLElement>(null);
  const measuredTabs = useRef<HTMLDivElement>(null);
  const measuredMore = useRef<HTMLSpanElement>(null);
  const more = useRef<HTMLDetailsElement>(null);

  useLayoutEffect(() => {
    const nav = navigation.current;
    const measurements = measuredTabs.current;
    const moreTrigger = measuredMore.current;
    if (!nav || !measurements || !moreTrigger) return;

    const measure = () => {
      const available = nav.clientWidth;
      if (measurements.getBoundingClientRect().width <= available) {
        setVisibleCount(tabs.length);
        return;
      }
      const gap = parseFloat(getComputedStyle(measurements).columnGap) || 0;
      const navGap = parseFloat(getComputedStyle(nav).columnGap) || 0;
      const tabWidth = available - moreTrigger.getBoundingClientRect().width - navGap;
      let used = 0;
      let count = 0;
      for (const tab of measurements.children) {
        const next = used + tab.getBoundingClientRect().width + (count ? gap : 0);
        if (next > tabWidth) break;
        used = next;
        count++;
      }
      setVisibleCount(count);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    observer.observe(measurements);
    observer.observe(moreTrigger);
    return () => observer.disconnect();
  }, [tabs.length]);

  useEffect(() => {
    if (more.current) more.current.open = false;
  }, [location.pathname, visibleCount]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => { if (more.current?.open && event.target instanceof Node && !more.current.contains(event.target)) more.current.open = false; };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && more.current?.open) { more.current.open = false; more.current.querySelector('summary')?.focus(); } };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape); };
  }, []);

  const pathFor = (segment: string) => segment ? `${root}/${segment}` : root;
  const isActive = (segment: string) => !!matchPath({ path: pathFor(segment), end: true }, location.pathname) || (!segment && !!matchPath(`${root}/board`, location.pathname)) || (segment === 'issues' && !!matchPath(`${root}/list`, location.pathname));
  const visible = tabs.slice(0, visibleCount);
  const overflow = tabs.slice(visibleCount);
  const activeOverflow = overflow.find(tab => isActive(tab.segment));

  return <nav ref={navigation} className="project-view-tabs" aria-label="Project views">
    <div className="project-tab-links">{visible.map(tab => <Link key={tab.segment} to={pathFor(tab.segment)} aria-current={isActive(tab.segment) ? 'page' : undefined} className={`view-tab ${isActive(tab.segment) ? 'active' : ''}`}><Icon name={tab.icon} size={17}/>{tab.label}</Link>)}</div>
    {overflow.length > 0 && <details className="project-more" ref={more}>
      <summary className={`view-tab project-more-trigger ${activeOverflow ? 'active' : ''}`} aria-label={activeOverflow ? `More project views, current view ${activeOverflow.label}` : 'More project views'}>More <Icon name="down" size={14}/></summary>
      <div className="popover project-more-menu">{overflow.map(tab => <Link key={tab.segment} to={pathFor(tab.segment)} aria-current={isActive(tab.segment) ? 'page' : undefined} className="popover-menu-item" onClick={() => { if (more.current) { more.current.open = false; more.current.querySelector('summary')?.focus(); } }}><Icon name={tab.icon}/>{tab.label}</Link>)}</div>
    </details>}
    <div className="project-tab-measure" aria-hidden="true">
      <div ref={measuredTabs} className="project-tab-links">{tabs.map(tab => <span className="view-tab" key={tab.segment}><Icon name={tab.icon} size={17}/>{tab.label}</span>)}</div>
      <span ref={measuredMore} className="view-tab project-more-trigger">More <Icon name="down" size={14}/></span>
    </div>
  </nav>;
}

export function ProjectPage() {
  const { projectKey = '' } = useParams();
  const project = useQuery(queries.project(projectKey));
  const user = useAuth().session!.user;
  const workspace = useWorkspace();
  if (project.isPending) return <div className="page"><Skeleton rows={5}/></div>;
  if (project.isError) return <div className="page"><ErrorState error={project.error} retry={() => void project.refetch()}/></div>;
  const writable = !project.data.isArchived && (project.data.role !== 'viewer' || user.globalRole === 'admin');
  const admin = project.data.role === 'admin' || user.globalRole === 'admin';
  return <div className="page"><div className="breadcrumbs"><Link to="/projects">Projects</Link><Icon name="chevron" size={15}/><span>{project.data.key}</span></div><header className="page-heading project-heading"><div className="project-title"><ProjectMark projectKey={projectKey} size="large"/><div><h1>{project.data.name}</h1><p>{project.data.description || `Project ${projectKey}`}</p></div></div>{writable && <Button className="primary" icon="plus" onClick={() => workspace.createIssue({ projectKey })}>Create issue</Button>}</header>
    {project.data.isArchived && <div className="notice"><Icon name="info"/>This project is archived. Its issues are read-only.</div>}
    <ProjectNavigation projectKey={projectKey} admin={admin}/>
    <Suspense fallback={<div className="card"><Skeleton rows={6}/></div>}><Outlet key={projectKey} context={{ ...workspace, project: project.data, writable, admin, createIssue: (initial = {}) => workspace.createIssue({ projectKey, ...initial }) }}/></Suspense>
  </div>;
}
