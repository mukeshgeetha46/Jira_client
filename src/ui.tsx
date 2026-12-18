import { cloneElement, createContext, isValidElement, useContext, useEffect, useId, useRef, useState, type ReactNode, type MouseEvent, type HTMLAttributes } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import type { FieldErrors, FieldValues, Resolver } from 'react-hook-form';
import type { z } from 'zod';
import type { Category, Priority } from './types';
import { errorMessage } from './api';

const paths = {
  dashboard: <><rect x="3" y="3" width="7" height="8" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="3" y="15" width="7" height="6" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/></>,
  projects: <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M8 5V3h8v2"/></>,
  search: <><circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 4 4"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/></>,
  moon: <path d="M20 15a8.5 8.5 0 0 1-11-11 8.5 8.5 0 1 0 11 11Z"/>,
  chevron: <path d="m9 6 6 6-6 6"/>,
  down: <path d="m6 9 6 6 6-6"/>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  check: <path d="m5 12 4 4L19 6"/>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  bookmark: <path d="M6 4h12v17l-6-4-6 4Z"/>,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></>,
  link: <><path d="m10 13 4-4M8 16l-1 1a3.5 3.5 0 0 1-5-5l4-4a3.5 3.5 0 0 1 5 0m2 8a3.5 3.5 0 0 0 5 0l4-4a3.5 3.5 0 0 0-5-5l-1 1"/></>,
  file: <><path d="M6 3h8l5 5v13H6zM14 3v6h5M9 14h7M9 17h5"/></>,
  upload: <><path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5"/></>,
  download: <path d="M12 4v12m-5-5 5 5 5-5M4 17v3h16v-3"/>,
  trash: <><path d="M5 7h14m-12 0 1 14h8l1-14M9 7V3h6v4M10 11v6m4-6v6"/></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></>,
  edit: <path d="m4 16-1 5 5-1L20 8l-4-4ZM14 6l4 4"/>,
  external: <path d="M13 4h7v7m0-7-9 9M10 5H4v15h15v-6"/>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  back: <path d="M20 12H5m6 6-6-6 6-6"/>,
  logout: <><path d="M11 4H5v16h6m2-8h8m-4-4 4 4-4 4"/></>,
  layers: <><path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/></>,
  target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.5"/></>,
  comment: <path d="M4 4h16v13H9l-5 4Z"/>,
  filter: <path d="M4 5h16l-6 7v7l-4-2v-5Z"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4"/></>,
  warning: <><path d="m12 3 10 18H2Z"/><path d="M12 9v5m0 3v.5"/></>,
  list: <path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1"/>,
  user: <><circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></>,
  settings: <><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/></>,
  grip: <><circle cx="9" cy="5" r=".8"/><circle cx="15" cy="5" r=".8"/><circle cx="9" cy="12" r=".8"/><circle cx="15" cy="12" r=".8"/><circle cx="9" cy="19" r=".8"/><circle cx="15" cy="19" r=".8"/></>,
  up: <path d="m6 15 6-6 6 6"/>,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18, className }: { name: IconName; size?: number; className?: string }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function Brand() {
  return <div className="brand"><span className="brand-mark" aria-hidden="true"><i/><i/><i/></span><div>Task<span>Forge</span><small>PROJECT WORKSPACE</small></div></div>;
}

const palette = ['jade', 'clay', 'blue', 'violet', 'ochre'];
const colorIndex = (value: string) => Array.from(value).reduce((sum, char) => sum + char.charCodeAt(0), 0) % palette.length;

export function ProjectMark({ projectKey, size = 'normal' }: { projectKey: string; size?: 'normal' | 'small' | 'large' }) {
  return <span aria-hidden="true" className={`project-mark ${palette[colorIndex(projectKey)]} ${size}`}>{projectKey.slice(0, 2)}</span>;
}

export function Avatar({ name, url, size = 'normal' }: { name?: string | null; url?: string | null; size?: 'normal' | 'large' | 'small' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [url]);
  const initials = (name || 'Unassigned').trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase()).join('');
  return <span className={`avatar ${size} ${palette[colorIndex(name || '')]}`} aria-label={name || 'Unassigned'}>{url && !failed ? <img src={url} alt="" onError={() => setFailed(true)}/> : initials}</span>;
}

export function StatusBadge({ status, category }: { status: string; category: Category }) {
  return <span className={`status-badge ${category}`}><span className="status-dot"/>{status}</span>;
}

export const priorities: Priority[] = ['lowest', 'low', 'medium', 'high', 'highest'];

export function PriorityMark({ priority }: { priority: Priority }) {
  return <span className={`priority-mark ${priority}`}><span className="priority-bars" aria-hidden="true"><i/><i/><i/></span>{priority[0].toUpperCase() + priority.slice(1)}</span>;
}

export function dateLabel(value?: string | null) {
  if (!value) return '—';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T00:00:00Z` : value);
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', ...(dateOnly ? { timeZone: 'UTC' } : {}) }).format(date);
}

export function timeLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

export function humanize(value: string) { return value.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase()); }
export function historyField(value: string) { return humanize(value.replace(/_id$/, '')).toLowerCase(); }

export function Button({ children, icon, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: IconName }) {
  return <button type="button" {...props} className={`button ${className}`}>{icon && <Icon name={icon}/>} {children}</button>;
}

export function IconButton({ icon, label, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string }) {
  return <button type="button" title={label} aria-label={label} {...props} className={`icon-button ${className}`}><Icon name={icon}/></button>;
}

export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: ReactNode }) {
  const id = useId();
  const control = isValidElement<HTMLAttributes<HTMLElement>>(children) && ['input', 'textarea', 'select'].includes(String(children.type))
    ? cloneElement(children, { 'aria-labelledby': `${id}-label`, 'aria-invalid': !!error || children.props['aria-invalid'], 'aria-describedby': [children.props['aria-describedby'], hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined })
    : children;
  return <label className="field"><span className="field-label" id={`${id}-label`}>{label}</span>{control}{hint && <span className="field-hint" id={`${id}-hint`}>{hint}</span>}{error && <span className="field-error" id={`${id}-error`} role="alert">{error}</span>}</label>;
}

export function Dialog({ title, children, onClose, wide = false, subtitle }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; subtitle?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const node = ref.current;
    const previous = document.activeElement;
    node?.showModal();
    return () => { if (node?.open) node.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} aria-labelledby={id} className={`dialog ${wide ? 'dialog-wide' : ''}`} onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog-inner"><div className="dialog-header"><div><h2 id={id}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><IconButton icon="close" label="Close dialog" onClick={onClose}/></div><div className="dialog-body">{children}</div></div>
  </dialog>;
}

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div className="skeleton-group" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, index) => <div key={index} className="skeleton-bar" style={{ width: `${index % 3 === 1 ? 78 : 100}%` }}/>)}</div>;
}

export function EmptyState({ icon = 'layers', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon"><Icon name={icon} size={25}/></span><h3>{title}</h3>{text && <p>{text}</p>}{action}</div>;
}

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return <div className="error-state" role="alert"><Icon name="warning"/><div>{errorMessage(error)}</div>{retry && <Button className="secondary compact" onClick={retry}>Try again</Button>}</div>;
}

export function Pagination({ page, totalPages, total, setPage }: { page: number; totalPages: number; total: number; setPage: (page: number) => void }) {
  return <div className="pagination"><span>{total} {total === 1 ? 'result' : 'results'}</span><div><Button className="secondary compact" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page} of {Math.max(1, totalPages)}</span><Button className="secondary compact" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</Button></div></div>;
}

type Toast = { id: number; message: string; kind: 'success' | 'error' };
const ToastContext = createContext<(message: string, kind?: Toast['kind']) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<Toast[]>([]);
  const container = useRef<HTMLDivElement>(null);
  const next = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const dismiss = (id: number) => { clearTimeout(timers.current.get(id)); timers.current.delete(id); setMessages((items) => items.filter((item) => item.id !== id)); };
  useEffect(() => () => timers.current.forEach((timer) => clearTimeout(timer)), []);
  useEffect(() => {
    const node = container.current;
    if (!node || typeof node.showPopover !== 'function') return;
    if (node.matches(':popover-open')) node.hidePopover();
    if (messages.length) node.showPopover();
  }, [messages]);
  const notify = (message: string, kind: Toast['kind'] = 'success') => {
    const id = next.current++;
    setMessages((items) => [...items.slice(-2), { id, message, kind }]);
    timers.current.set(id, setTimeout(() => dismiss(id), 4500));
  };
  return <ToastContext.Provider value={notify}>{children}<div ref={container} className="toasts" popover="manual" aria-live="polite">{messages.map((toast) => <div className={`toast ${toast.kind}`} key={toast.id}><Icon name={toast.kind === 'success' ? 'check' : 'warning'}/><span>{toast.message}</span><IconButton icon="close" label="Dismiss notification" onClick={() => dismiss(toast.id)}/></div>)}</div></ToastContext.Provider>;
}

export const useToast = () => useContext(ToastContext);

export function formResolver<T extends FieldValues>(schema: z.ZodType<T>): Resolver<T> {
  return (values) => {
    const parsed = schema.safeParse(values);
    if (parsed.success) return { values: parsed.data, errors: {} };
    const errors: Record<string, { type: string; message: string }> = {};
    parsed.error.issues.forEach((issue) => { const key = issue.path.join('.'); if (!errors[key]) errors[key] = { type: issue.code, message: issue.message }; });
    return { values: {}, errors: errors as FieldErrors<T> };
  };
}

export function useOpenIssue() {
  const location = useLocation();
  const navigate = useNavigate();
  return (issueKey: string) => {
    if (location.pathname.startsWith('/issues/')) { navigate(`/issues/${issueKey}`); return; }
    const params = new URLSearchParams(location.search);
    params.set('issue', issueKey);
    navigate({ pathname: location.pathname, search: params.toString() });
  };
}

export function IssueAnchor({ issueKey, children, className }: { issueKey: string; children?: ReactNode; className?: string }) {
  const open = useOpenIssue();
  const handle = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open(issueKey);
  };
  return <Link className={className} to={`/issues/${issueKey}`} onClick={handle}>{children ?? issueKey}</Link>;
}
