import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, auth, errorMessage } from './api';
import { useAuth } from './auth';
import type { CreateIssueOptions } from './create-dialogs';
import { queries } from './queries';
import type { Notification } from './types';
import { Avatar, Brand, Button, Dialog, EmptyState, ErrorState, Icon, IconButton, IssueAnchor, ProjectMark, Skeleton, timeLabel, useOpenIssue, useToast } from './ui';
import type { WorkspaceActions } from './workspace';

const CreateIssueDialog = lazy(() => import('./create-dialogs').then((module) => ({ default: module.CreateIssueDialog })));
const CreateProjectDialog = lazy(() => import('./create-dialogs').then((module) => ({ default: module.CreateProjectDialog })));
const IssueDialog = lazy(() => import('./issue-detail').then((module) => ({ default: module.IssueDialog })));

function LoadingDialog({ title, onClose }: { title: string; onClose: () => void }) {
  return <Dialog title={title} onClose={onClose}><Skeleton rows={4}/></Dialog>;
}

function useDismiss(open: boolean, close: () => void, node: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return;
    const pointer = (event: PointerEvent) => { if (event.target instanceof Node && !node.current?.contains(event.target)) close(); };
    const keyboard = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (node.current?.contains(document.activeElement)) node.current.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
      close();
    };
    document.addEventListener('pointerdown', pointer);
    document.addEventListener('keydown', keyboard);
    return () => { document.removeEventListener('pointerdown', pointer); document.removeEventListener('keydown', keyboard); };
  }, [open, close, node]);
}

function Sidebar({ open, close, createProject }: { open: boolean; close: () => void; createProject: () => void }) {
  const user = useAuth().session!.user;
  const projects = useQuery(queries.projects());
  const filters = useQuery(queries.filters());
  return <><button type="button" className={`mobile-scrim ${open ? 'visible' : ''}`} aria-label="Close navigation" tabIndex={-1} onClick={close}/><aside id="workspace-navigation" className={`sidebar ${open ? 'sidebar-open' : ''}`} aria-label="Workspace navigation"><div className="sidebar-brand"><Link to="/" onClick={close}><Brand/></Link><IconButton className="mobile-only" icon="close" label="Close menu" onClick={close}/></div>
    <nav className="sidebar-nav"><div className="nav-group"><span className="nav-heading">Workspace</span><NavLink end to="/" className="nav-link" onClick={close}><Icon name="dashboard"/> Dashboard</NavLink><NavLink end to="/projects" className="nav-link" onClick={close}><Icon name="projects"/> Projects</NavLink><NavLink to="/search" className="nav-link" onClick={close}><Icon name="list"/> All issues</NavLink></div>
      <div className="nav-group"><div className="nav-heading with-action"><span>Your projects</span><IconButton icon="plus" label="Add project" onClick={() => { close(); createProject(); }}/></div>{projects.isPending ? <Skeleton rows={2}/> : projects.isError ? <button type="button" className="nav-link" onClick={() => void projects.refetch()}>Retry projects</button> : projects.data.filter((project) => !project.isArchived).length ? projects.data.filter((project) => !project.isArchived).map((project) => <NavLink key={project.id} to={`/projects/${project.key}`} className="nav-link project-nav-link" onClick={close}><ProjectMark projectKey={project.key} size="small"/><span>{project.name}</span></NavLink>) : <button type="button" className="nav-link nav-create" onClick={() => { close(); createProject(); }}><Icon name="plus"/> New project</button>}</div>
      <div className="nav-group"><span className="nav-heading">Saved filters</span>{filters.isPending ? <Skeleton rows={1}/> : filters.isError ? <button type="button" className="nav-link" onClick={() => void filters.refetch()}>Retry filters</button> : filters.data.length ? filters.data.map((filter) => <NavLink key={filter.id} to={`/filters/${filter.id}`} className="nav-link" onClick={close}><Icon name="bookmark"/><span>{filter.name}</span></NavLink>) : <span className="nav-empty">No saved filters yet</span>}</div>
      {user.globalRole === 'admin' && <div className="nav-group"><span className="nav-heading">Administration</span><NavLink to="/admin" className="nav-link" onClick={close}><Icon name="user"/> User management</NavLink></div>}
    </nav><div className="sidebar-bottom"><div className="workspace-indicator"><span className="workspace-avatar">TF</span><div><strong>TaskForge</strong><small>Your workspace</small></div></div></div></aside></>;
}

function GlobalSearch() {
  const [value, setValue] = useState('');
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const resultsId = useId();
  useDismiss(open, () => setOpen(false), ref);
  useEffect(() => { const timer = setTimeout(() => setTerm(value.trim()), 250); return () => clearTimeout(timer); }, [value]);
  const query = useQuery({ ...queries.issues({ q: term, limit: 5 }), enabled: open && !!term && term === value.trim() });

  function submit() { setOpen(false); navigate(`/search${value.trim() ? `?q=${encodeURIComponent(value.trim())}` : ''}`); }

  return <div className="global-search" ref={ref} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown={(event) => {
    if (event.key === 'Escape' && open) { event.preventDefault(); input.current?.focus(); setOpen(false); return; }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    if (!open && event.target === input.current && value.trim()) { event.preventDefault(); setOpen(true); return; }
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('.search-results a, .search-results button:not(:disabled)') ?? []);
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? items.length - 1 : index - 1;
    if (next < 0 || next >= items.length) input.current?.focus(); else items[next].focus();
  }}><form role="search" className="search-input" onSubmit={(event) => { event.preventDefault(); submit(); }}><Icon name="search" size={20}/><input ref={input} aria-label="Global search" aria-controls={open && value.trim() ? resultsId : undefined} placeholder="Search issues…" value={value} maxLength={250} onFocus={() => setOpen(true)} onChange={(event) => { setValue(event.target.value); setOpen(true); }}/>{value && <IconButton icon="close" label="Clear search" onClick={() => { setValue(''); setTerm(''); input.current?.focus(); }}/>}</form>
    {open && value.trim() && <div className="popover search-results" id={resultsId} role="region" aria-label="Matching issues"><div className="popover-heading"><strong>Matching issues</strong></div>{query.isPending || term !== value.trim() ? <Skeleton rows={2}/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : query.data?.data.length ? <ul>{query.data.data.map((issue) => <li key={issue.id} onClick={() => { input.current?.focus(); setOpen(false); }}><IssueAnchor issueKey={issue.issueKey}><span className="search-result-key">{issue.issueKey}</span><strong>{issue.title}</strong></IssueAnchor></li>)}</ul> : <EmptyState icon="search" title="No matching issues"/>}<button type="button" className="popover-footer" onClick={submit}>View all results <Icon name="arrow" size={15}/></button></div>}
  </div>;
}

function NotificationMenu() {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  const count = useQuery(queries.unreadCount());
  const notifications = useQuery({ ...queries.notifications(page), enabled: open });
  const client = useQueryClient();
  const toast = useToast();
  const openIssue = useOpenIssue();
  const [pending, setPending] = useState(false);

  async function mark(path: string) {
    try { setPending(true); await api(path, { method: 'PATCH' }); await client.invalidateQueries({ queryKey: ['notifications'] }); }
    catch (error) { toast(errorMessage(error), 'error'); }
    finally { setPending(false); }
  }
  async function view(notification: Notification) {
    if (!notification.isRead) await mark(`/notifications/${notification.id}/read`);
    if (notification.issueKey) { setOpen(false); openIssue(notification.issueKey); }
  }

  const unread = count.data?.count || 0;
  return <div className="header-popover" ref={ref}><button type="button" className="icon-button notification-button" title="Notifications" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} onClick={() => { setOpen(!open); if (!open) setPage(1); }}><Icon name="bell" size={21}/>{unread > 0 && <span className="notification-count">{unread > 99 ? '99+' : unread}</span>}</button>
    {open && <div className="popover notification-popover"><div className="popover-heading"><strong>Notifications</strong><button type="button" className="text-link" disabled={pending || !unread} onClick={() => void mark('/notifications/read-all')}>Mark all read</button></div>{notifications.isPending ? <Skeleton rows={3}/> : notifications.isError ? <ErrorState error={notifications.error} retry={() => void notifications.refetch()}/> : notifications.data.data.length ? <ul className="notification-list">{notifications.data.data.map((notification) => <li key={notification.id}><button className={!notification.isRead ? 'unread' : ''} type="button" onClick={() => void view(notification)}><span className="notice-avatar"><Icon name={notification.type === 'mention' ? 'comment' : 'bell'}/></span><span><strong>{notification.message}</strong><small>{timeLabel(notification.createdAt)}</small></span>{!notification.isRead && <i className="unread-dot"/>}</button></li>)}</ul> : <EmptyState icon="bell" title="You're all caught up" text="New notifications will appear here."/>}{notifications.data && notifications.data.pagination.totalPages > 1 && <div className="popover-footer"><Button className="secondary compact" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><Button className="secondary compact" disabled={page === notifications.data.pagination.totalPages} onClick={() => setPage(page + 1)}>Next</Button></div>}</div>}
  </div>;
}

function UserMenu() {
  const navigate = useNavigate();
  const user = useAuth().session!.user;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  return <div className="header-popover" ref={ref}><button type="button" className="user-menu-button" title="Account menu" aria-label="Account menu" aria-expanded={open} onClick={() => setOpen(!open)}><Avatar name={user.name} url={user.avatarUrl}/><span>{user.name}</span><Icon name="down" size={15}/></button>{open && <div className="popover user-popover"><div className="user-info"><Avatar name={user.name} url={user.avatarUrl} size="large"/><div><strong>{user.name}</strong><small>{user.email}</small></div></div><Link className="popover-menu-item" to="/account" onClick={() => setOpen(false)}><Icon name="settings"/> Account settings</Link><button type="button" className="popover-menu-item" disabled={pending} onClick={async () => { setPending(true); try { await auth.signOut(); navigate('/login', { replace: true }); } catch (error) { toast(errorMessage(error), 'error'); setPending(false); } }}><Icon name="logout"/>{pending ? 'Signing out…' : 'Sign out'}</button></div>}</div>;
}

function initialTheme(): 'light' | 'dark' {
  try { return localStorage.getItem('taskforge-theme') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export function AppShell() {
  const [drawer, setDrawer] = useState(false);
  const [theme, setTheme] = useState(initialTheme);
  const [projectDialog, setProjectDialog] = useState(false);
  const [issueDialog, setIssueDialog] = useState<CreateIssueOptions | null>(null);
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const projectKey = /^\/projects\/([^/]+)/.exec(location.pathname)?.[1];
  const selectedIssue = params.get('issue')?.toUpperCase();
  const openIssueKey = selectedIssue && /^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/.test(selectedIssue) ? selectedIssue : null;
  const createIssue = (options?: CreateIssueOptions) => setIssueDialog(options ?? { projectKey });
  const workspace: WorkspaceActions = { createIssue, createProject: () => setProjectDialog(true) };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('taskforge-theme', theme); } catch { /* preference storage is optional */ }
  }, [theme]);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'c' || event.ctrlKey || event.metaKey || event.altKey || event.repeat || event.defaultPrevented || drawer || document.querySelector('dialog[open]')) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select, [role="textbox"]'))) return;
      event.preventDefault();
      setIssueDialog({ projectKey });
    };
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [projectKey, drawer]);
  useEffect(() => { setDrawer(false); }, [location.pathname]);
  useEffect(() => {
    if (!drawer) return;
    const navigation = document.getElementById('workspace-navigation');
    const media = matchMedia('(max-width: 900px)');
    navigation?.querySelector<HTMLButtonElement>('button[aria-label="Close menu"]')?.focus();
    const close = () => setDrawer(false);
    const resize = () => { if (!media.matches) close(); };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) { event.preventDefault(); close(); }
    };
    media.addEventListener('change', resize);
    document.addEventListener('keydown', key);
    return () => {
      media.removeEventListener('change', resize);
      document.removeEventListener('keydown', key);
      if (media.matches && !document.querySelector('dialog[open]')) requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')?.focus());
    };
  }, [drawer]);

  function closeIssue() { const next = new URLSearchParams(params); next.delete('issue'); setParams(next, { replace: true }); }

  return <div className="app-shell"><Sidebar open={drawer} close={() => setDrawer(false)} createProject={workspace.createProject}/><div className="workspace" inert={drawer}><a className="skip-link" href="#main-content">Skip to content</a><header className="topbar"><div className="topbar-left"><IconButton className="mobile-only" icon="menu" label="Open navigation" aria-expanded={drawer} aria-controls="workspace-navigation" onClick={() => setDrawer(true)}/><GlobalSearch/></div><div className="topbar-actions"><Button className="primary create-issue-button" icon="plus" onClick={() => createIssue()} title="Create issue (C)"><span>Create issue</span><kbd>C</kbd></Button><div className="topbar-divider"/><IconButton icon={theme === 'light' ? 'moon' : 'sun'} label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`} onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}/><NotificationMenu/><div className="topbar-divider user-divider"/><UserMenu/></div></header><main id="main-content" tabIndex={-1} className="workspace-content"><Suspense fallback={<div className="page"><Skeleton rows={6}/></div>}><Outlet context={workspace}/></Suspense></main></div>
    {openIssueKey && <Suspense fallback={<LoadingDialog title="Loading issue" onClose={closeIssue}/>}><IssueDialog key={openIssueKey} issueKey={openIssueKey} onClose={closeIssue} createIssue={createIssue}/></Suspense>}
    {projectDialog && <Suspense fallback={<LoadingDialog title="Loading project form" onClose={() => setProjectDialog(false)}/>}><CreateProjectDialog onClose={() => setProjectDialog(false)}/></Suspense>}
    {issueDialog && <Suspense fallback={<LoadingDialog title="Loading issue form" onClose={() => setIssueDialog(null)}/>}><CreateIssueDialog initial={issueDialog} onClose={() => setIssueDialog(null)}/></Suspense>}</div>;
}
