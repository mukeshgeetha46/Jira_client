import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiError, auth } from './api';
import { AuthPage, ProtectedRoutes } from './auth';
import { Brand, EmptyState, Skeleton, ToastProvider } from './ui';
import './styles.css';

const AppShell = lazy(() => import('./shell').then((module) => ({ default: module.AppShell })));
const DashboardPage = lazy(() => import('./dashboard').then((module) => ({ default: module.DashboardPage })));
const IssuePage = lazy(() => import('./issue-detail').then((module) => ({ default: module.IssuePage })));
const SavedFilterPage = lazy(() => import('./issues-list').then((module) => ({ default: module.SavedFilterPage })));
const SearchPage = lazy(() => import('./issues-list').then((module) => ({ default: module.SearchPage })));
const ProjectPage = lazy(() => import('./projects').then((module) => ({ default: module.ProjectPage })));
const ProjectsPage = lazy(() => import('./projects').then((module) => ({ default: module.ProjectsPage })));
const BoardPage = lazy(() => import('./board').then((module) => ({ default: module.BoardPage })));
const BacklogPage = lazy(() => import('./backlog').then((module) => ({ default: module.BacklogPage })));
const ProjectListPage = lazy(() => import('./project-list').then((module) => ({ default: module.ProjectListPage })));
const TimelinePage = lazy(() => import('./project-reports').then((module) => ({ default: module.TimelinePage })));
const ReportsPage = lazy(() => import('./project-reports').then((module) => ({ default: module.ReportsPage })));
const ProjectSettingsPage = lazy(() => import('./project-settings').then((module) => ({ default: module.ProjectSettingsPage })));
const SummaryPage = lazy(() => import('./project-overview').then((module) => ({ default: module.SummaryPage })));
const CalendarPage = lazy(() => import('./project-overview').then((module) => ({ default: module.CalendarPage })));
const FormsPage = lazy(() => import('./project-organize').then((module) => ({ default: module.FormsPage })));
const GoalsPage = lazy(() => import('./project-organize').then((module) => ({ default: module.GoalsPage })));
const ComponentsPage = lazy(() => import('./project-organize').then((module) => ({ default: module.ComponentsPage })));
const AttachmentsPage = lazy(() => import('./project-attachments').then((module) => ({ default: module.AttachmentsPage })));
const AccountPage = lazy(() => import('./account').then((module) => ({ default: module.AccountPage })));
const AdminPage = lazy(() => import('./account').then((module) => ({ default: module.AdminPage })));

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: (attempt, error) => attempt < 1 && (!(error instanceof ApiError) || error.status >= 500) }, mutations: { retry: false } } });

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <main className="page" role="alert"><EmptyState icon="warning" title="TaskForge could not load" text="Reload the page to recover." action={<button className="button primary" onClick={() => location.reload()}>Reload page</button>}/></main> : this.props.children;
  }
}
try { document.documentElement.dataset.theme = localStorage.getItem('taskforge-theme') === 'dark' ? 'dark' : 'light'; } catch { /* default light theme */ }

function App() {
  useEffect(() => {
    let identity = auth.snapshot().session?.user.id;
    const unsubscribe = auth.subscribe(() => {
      const next = auth.snapshot().session?.user.id;
      if (next !== identity) { queryClient.clear(); identity = next; }
    });
    auth.initialize();
    return unsubscribe;
  }, []);
  return <BrowserRouter><Suspense fallback={<div className="boot-screen"><Brand/><Skeleton rows={3}/></div>}><Routes>
    <Route path="/login" element={<AuthPage key="login" mode="login"/>}/>
    <Route path="/register" element={<AuthPage key="register" mode="register"/>}/>
    <Route path="/forgot-password" element={<AuthPage key="forgot" mode="forgot"/>}/>
    <Route path="/reset-password" element={<AuthPage key="reset" mode="reset"/>}/>
    <Route element={<ProtectedRoutes/>}><Route element={<AppShell/>}>
      <Route index element={<DashboardPage/>}/><Route path="projects" element={<ProjectsPage/>}/><Route path="projects/:projectKey" element={<ProjectPage/>}>
        <Route index element={<BoardPage/>}/><Route path="board" element={<BoardPage/>}/><Route path="summary" element={<SummaryPage/>}/><Route path="backlog" element={<BacklogPage/>}/><Route path="active-sprints" element={<BoardPage key="active" activeSprintOnly/>}/><Route path="issues" element={<ProjectListPage/>}/><Route path="list" element={<ProjectListPage/>}/><Route path="timeline" element={<TimelinePage/>}/><Route path="calendar" element={<CalendarPage/>}/><Route path="reports" element={<ReportsPage/>}/><Route path="forms" element={<FormsPage/>}/><Route path="goals" element={<GoalsPage/>}/><Route path="components" element={<ComponentsPage/>}/><Route path="attachments" element={<AttachmentsPage/>}/><Route path="settings" element={<ProjectSettingsPage/>}/>
      </Route><Route path="issues/:issueKey" element={<IssuePage/>}/><Route path="search" element={<SearchPage/>}/><Route path="filters/:filterId" element={<SavedFilterPage/>}/><Route path="account" element={<AccountPage/>}/><Route path="admin" element={<AdminPage/>}/>
      <Route path="*" element={<div className="page"><EmptyState title="Page not found" action={<Link className="button primary" to="/">Return to dashboard</Link>}/></div>}/>
    </Route></Route>
  </Routes></Suspense></BrowserRouter>;
}

createRoot(document.getElementById('root')!).render(<ErrorBoundary><QueryClientProvider client={queryClient}><ToastProvider><App/></ToastProvider></QueryClientProvider></ErrorBoundary>);
