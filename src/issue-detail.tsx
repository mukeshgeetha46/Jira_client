import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, errorMessage, getData } from './api';
import { useAuth } from './auth';
import type { CreateIssueOptions } from './create-dialogs';
import { IssueActivity, IssueAttachments, IssueLinks, useIssueAction } from './issue-activity';
import { invalidateIssue, queries } from './queries';
import { RichDescription } from './rich-text';
import type { Issue, IssueEdits, Member, ProjectSettings, Sprint } from './types';
import { Avatar, Button, Dialog, ErrorState, Field, Icon, IconButton, IssueAnchor, Skeleton, StatusBadge, formResolver, priorities, timeLabel, useOpenIssue, useToast } from './ui';
import { useWorkspace } from './workspace';

type Patch = (fields: IssueEdits) => Promise<boolean>;
const titleSchema = z.object({ title: z.string().trim().min(1, 'Enter a title.').max(250) });

function IssueTitle({ title, editable, onSave }: { title: string; editable: boolean; onSave: Patch }) {
  const [editing, setEditing] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<{ title: string }>({ defaultValues: { title }, resolver: formResolver(titleSchema) });
  if (!editing) return <div className="issue-title-row"><h1>{title}</h1>{editable && <IconButton icon="edit" label="Edit title" onClick={() => { reset({ title }); setEditing(true); }}/>}</div>;
  return <form className="inline-title-form" onSubmit={handleSubmit(async (fields) => { if (await onSave(fields)) setEditing(false); })} noValidate><Field label="Issue title" error={errors.title?.message}><input autoFocus {...register('title')} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setEditing(false); } }}/></Field><div className="section-actions"><Button className="secondary compact" onClick={() => setEditing(false)}>Cancel</Button><Button type="submit" className="primary compact" disabled={isSubmitting}>Save title</Button></div></form>;
}

function StoryPoints({ value, disabled, onSave }: { value: number | null; disabled: boolean; onSave: Patch }) {
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  const [error, setError] = useState('');
  useEffect(() => { setDraft(value === null ? '' : String(value)); setError(''); }, [value]);
  async function save() {
    const next = draft === '' ? null : Number(draft);
    if (next !== null && (!Number.isInteger(next) || next < 0 || next > 1000)) { setError('Enter an integer from 0 to 1000.'); return; }
    if (next !== value && !await onSave({ storyPoints: next })) setDraft(value === null ? '' : String(value));
  }
  return <Field label="Story points" error={error}><input type="number" min={0} max={1000} disabled={disabled} value={draft} placeholder="Unestimated" onChange={(event) => { setDraft(event.target.value); setError(''); }} onBlur={() => void save()} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}/></Field>;
}

function IssueMetadata({ issue, settings, members, sprints, editable, saving, onSave }: { issue: Issue; settings: ProjectSettings; members: Member[]; sprints: Sprint[]; editable: boolean; saving: boolean; onSave: Patch }) {
  const parentQuery = useQuery(queries.allIssues({ project: issue.projectKey, sort: 'key', direction: 'asc' }, issue.typeKind !== 'epic'));
  const parentOptions = (parentQuery.data ?? []).filter((parent) => parent.id !== issue.id && parent.typeKind === (issue.typeKind === 'subtask' ? 'standard' : 'epic'));
  const disabled = !editable || saving;
  const statuses = settings.workflows.find((workflow) => workflow.id === issue.workflowId)?.statuses ?? [];
  const labelIds = issue.labels.map((label) => label.id);
  const selectedAssignee = members.find((member) => member.id === issue.assigneeId);
  return <aside className="metadata-card"><div className="section-heading"><h3>Details</h3>{saving && <small className="muted">Saving…</small>}</div>
    <div className="metadata-fields"><Field label="Status"><select className={`status-select ${issue.statusCategory}`} aria-label="Status" value={issue.statusId} disabled={disabled} onChange={(event) => void onSave({ statusId: event.target.value })}>{statuses.map((status) => <option key={status.id} value={status.id}>{status.name}</option>)}{!statuses.some((status) => status.id === issue.statusId) && <option value={issue.statusId}>{issue.statusName}</option>}</select></Field>
      <Field label="Issue type"><select value={issue.typeId} disabled={disabled} onChange={(event) => void onSave({ typeId: event.target.value })}>{settings.issueTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></Field>
      <Field label="Priority"><select value={issue.priority} disabled={disabled} onChange={(event) => void onSave({ priority: event.target.value as Issue['priority'] })}>{priorities.map((priority) => <option value={priority} key={priority}>{priority[0].toUpperCase() + priority.slice(1)}</option>)}</select></Field>
      <Field label="Assignee"><div className="assignee-control"><Avatar name={selectedAssignee?.name || issue.assigneeName} url={selectedAssignee?.avatarUrl} size="small"/><select value={issue.assigneeId || ''} disabled={disabled} onChange={(event) => void onSave({ assigneeId: event.target.value || null })}><option value="">Unassigned</option>{members.filter((member) => member.isActive || member.id === issue.assigneeId).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}{issue.assigneeId && !selectedAssignee && <option value={issue.assigneeId}>{issue.assigneeName || 'Former user'}</option>}</select></div></Field>
      <Field label="Sprint"><select value={issue.sprintId || ''} disabled={disabled} onChange={(event) => void onSave({ sprintId: event.target.value || null })}><option value="">Backlog</option>{sprints.filter((sprint) => sprint.state !== 'completed' || sprint.id === issue.sprintId).map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name} ({sprint.state})</option>)}</select></Field>
      {issue.typeKind !== 'epic' && <Field label={issue.typeKind === 'subtask' ? 'Parent issue' : 'Parent epic'}><select value={issue.parentId || ''} disabled={disabled || parentQuery.isPending} onChange={(event) => void onSave({ parentId: event.target.value || null })}><option value="">None</option>{parentOptions.map((parent) => <option key={parent.id} value={parent.id}>{parent.issueKey} · {parent.title}</option>)}{issue.parentId && !parentOptions.some((parent) => parent.id === issue.parentId) && <option value={issue.parentId}>{issue.parentKey}</option>}</select></Field>}
      <StoryPoints value={issue.storyPoints} disabled={disabled} onSave={onSave}/>
      <Field label="Start date"><input type="date" value={issue.startDate || ''} disabled={disabled} onChange={(event) => void onSave({ startDate: event.target.value || null })}/></Field>
      <Field label="Due date"><input type="date" value={issue.dueDate || ''} disabled={disabled} onChange={(event) => void onSave({ dueDate: event.target.value || null })}/></Field>
      <fieldset className="labels-field"><legend>Labels</legend><div className="labels-wrap">{issue.labels.map((label) => <span key={label.id} className="issue-label"><i style={{ background: label.color }}/>{label.name}</span>)}{!issue.labels.length && <span className="muted small-text">No labels</span>}</div>{editable && settings.labels.length > 0 && <details className="label-options"><summary>Edit labels</summary>{settings.labels.map((label) => <label key={label.id} className="check-label"><input type="checkbox" checked={labelIds.includes(label.id)} disabled={disabled} onChange={(event) => void onSave({ labelIds: event.target.checked ? [...labelIds, label.id] : labelIds.filter((id) => id !== label.id) })}/><span className="label-dot" style={{ background: label.color }}/>{label.name}</label>)}</details>}</fieldset>
      <div className="metadata-static"><span>Reporter</span><div><Avatar name={issue.reporterName} size="small"/> {issue.reporterName || 'Former user'}</div></div>
      {issue.resolution && <div className="metadata-static"><span>Resolution</span><div>{issue.resolution}</div></div>}
    </div><div className="metadata-dates"><span>Created {timeLabel(issue.createdAt)}</span><span>Updated {timeLabel(issue.updatedAt)}</span></div></aside>;
}

function IssueChildren({ issue, settings, editable, createIssue }: { issue: Issue; settings: ProjectSettings; editable: boolean; createIssue: (options: CreateIssueOptions) => void }) {
  const endpoint = issue.typeKind === 'epic' ? 'epic-children' : 'subtasks';
  const query = useQuery({ queryKey: ['issue', issue.issueKey, endpoint], queryFn: ({ signal }) => getData<Issue[]>(`/issues/${issue.issueKey}/${endpoint}`, { signal }), enabled: issue.typeKind !== 'subtask' });
  const action = useIssueAction(issue.issueKey, [endpoint]);
  if (issue.typeKind === 'subtask') return null;
  const isEpic = issue.typeKind === 'epic';
  return <section className="issue-section"><div className="section-heading"><h3>{isEpic ? 'Epic children' : 'Subtasks'} {query.data?.length ? <span className="count-small">{query.data.filter((child) => child.statusCategory === 'done').length}/{query.data.length}</span> : ''}</h3>{editable && <Button className="quiet compact" icon="plus" onClick={() => createIssue({ projectKey: issue.projectKey, parentId: issue.id, parentTitle: `${issue.issueKey} · ${issue.title}`, kind: isEpic ? 'standard' : 'subtask' })}>{isEpic ? 'Add child' : 'Add subtask'}</Button>}</div>
    {query.isPending ? <Skeleton rows={2}/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : query.data.length ? <ul className="detail-list">{query.data.map((child) => {
      const done = child.statusCategory === 'done';
      const statuses = settings.workflows.find((workflow) => workflow.id === child.workflowId)?.statuses || [];
      const target = done ? statuses.find((status) => status.category === 'todo') ?? statuses.find((status) => status.category !== 'done') : statuses.find((status) => status.category === 'done');
      return <li key={child.id}><input type="checkbox" checked={done} disabled={!editable || action.pending || !target} aria-label={`Complete ${child.issueKey}`} onChange={() => { if (target) void action.run(() => getData(`/issues/${child.issueKey}/status`, { method: 'PATCH', body: { statusId: target.id } }), 'Subtask updated'); }}/><div className="detail-list-main"><IssueAnchor issueKey={child.issueKey} className={`detail-link ${done ? 'done-child' : ''}`}><span>{child.issueKey}</span> {child.title}</IssueAnchor></div><StatusBadge status={child.statusName} category={child.statusCategory}/></li>;
    })}</ul> : <p className="muted small-text">{isEpic ? 'No child issues.' : 'No subtasks.'}</p>}
  </section>;
}

async function copyCanonicalLink(key: string) {
  const url = `${window.location.origin}/issues/${key}`;
  try { await navigator.clipboard.writeText(url); return; }
  catch { const textarea = document.createElement('textarea'); textarea.value = url; textarea.style.position = 'fixed'; textarea.style.opacity = '0'; document.body.append(textarea); textarea.select(); const copied = document.execCommand('copy'); textarea.remove(); if (!copied) throw new Error('Could not copy the link. Open the full issue page to copy its address.'); }
}

function IssueDetailContent({ issue, createIssue, modal, onClose }: { issue: Issue; createIssue: (options: CreateIssueOptions) => void; modal: boolean; onClose?: () => void }) {
  const project = useQuery(queries.project(issue.projectKey));
  const settings = useQuery(queries.settings(issue.projectKey));
  const members = useQuery(queries.members(issue.projectKey));
  const sprints = useQuery(queries.sprints(issue.projectKey));
  const user = useAuth().session!.user;
  const client = useQueryClient();
  const toast = useToast();
  const openIssue = useOpenIssue();
  const navigate = useNavigate();
  const action = useIssueAction(issue.issueKey);
  const editable = !!project.data && !project.data.isArchived && (project.data.role !== 'viewer' || user.globalRole === 'admin');
  const admin = project.data?.role === 'admin' || user.globalRole === 'admin';
  const edit = useMutation({ mutationFn: (body: IssueEdits) => getData<Issue>(`/issues/${issue.issueKey}`, { method: 'PATCH', body }),
    onSuccess: async (updated, fields) => {
      client.setQueryData(queries.issue(issue.issueKey).queryKey, updated);
      if (fields.parentId !== undefined || fields.typeId !== undefined) await invalidateIssue(client);
      else await invalidateIssue(client, issue.issueKey, []);
      toast('Issue updated');
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const save: Patch = async (fields) => { try { await edit.mutateAsync(fields); return true; } catch { return false; } };

  useEffect(() => { void client.invalidateQueries({ queryKey: ['dashboard'] }); }, [client, issue.id]);
  const metadata = settings.data && members.data && sprints.data;

  async function clone() {
    let created: Issue | undefined;
    const success = await action.run(async () => { created = await getData<Issue>(`/issues/${issue.issueKey}/clone`, { method: 'POST' }); }, 'Issue cloned');
    if (success && created) openIssue(created.issueKey);
  }

  async function remove() {
    if (!confirm(`Delete ${issue.issueKey}? This also removes its collaboration history.`)) return;
    // Leave the detail view as soon as the deletion succeeds, before refetching the issue list.
    try { await api(`/issues/${issue.issueKey}`, { method: 'DELETE' }); onClose ? onClose() : navigate(`/projects/${issue.projectKey}`); await invalidateIssue(client); toast('Issue deleted'); }
    catch (error) { toast(errorMessage(error), 'error'); }
  }

  return <article className="issue-detail"><div className="issue-detail-top"><div className="breadcrumbs">{!modal && <><Link to={`/projects/${issue.projectKey}`}>{project.data?.name || issue.projectKey}</Link><Icon name="chevron" size={14}/><span>{issue.issueKey}</span></>}<StatusBadge status={issue.statusName} category={issue.statusCategory}/></div><div className="issue-header-actions">
      <Button className={`secondary compact ${issue.isWatching ? 'watching' : ''}`} icon="eye" aria-label={issue.isWatching ? 'Unwatch issue' : 'Watch issue'} aria-pressed={issue.isWatching} disabled={action.pending} onClick={() => void action.run(() => api(`/issues/${issue.issueKey}/watch`, { method: issue.isWatching ? 'DELETE' : 'PUT' }), issue.isWatching ? 'Stopped watching' : 'Watching issue')}>{issue.isWatching ? 'Watching' : 'Watch'}</Button>
      <IconButton icon="copy" label="Copy issue link" onClick={() => { void copyCanonicalLink(issue.issueKey).then(() => toast('Issue link copied')).catch((error) => toast(errorMessage(error), 'error')); }}/>{modal && <Link to={`/issues/${issue.issueKey}`} className="icon-button" aria-label="Open full issue page" title="Open full issue page"><Icon name="external"/></Link>}
      {editable && <details className="issue-actions-menu"><summary className="icon-button" aria-label="More issue actions"><Icon name="down"/></summary><div className="popover issue-menu"><button type="button" onClick={() => void clone()} disabled={action.pending}><Icon name="copy"/> Clone issue</button><button type="button" className="danger-text" onClick={() => void remove()}><Icon name="trash"/> Delete issue</button></div></details>}
    </div></div>
    <IssueTitle title={issue.title} editable={editable} onSave={save}/>
    {project.data?.isArchived && <div className="notice"><Icon name="info"/>This project is archived.</div>}
    <div className="issue-detail-grid"><div className="issue-main"><section className="issue-section"><RichDescription value={issue.description} editable={editable} onSave={(description) => save({ description })}/></section>
      {settings.data && <IssueChildren issue={issue} settings={settings.data} editable={editable} createIssue={createIssue}/>}
      <IssueLinks issue={issue} editable={editable}/><IssueAttachments issue={issue} editable={editable} admin={admin} userId={user.id}/><IssueActivity issue={issue} members={members.data || []} settings={settings.data} sprints={sprints.data || []} editable={editable} admin={admin} userId={user.id}/>
    </div><div>{metadata ? <IssueMetadata issue={issue} settings={settings.data!} members={members.data!} sprints={sprints.data!} editable={editable} saving={edit.isPending} onSave={save}/> : (settings.isError || members.isError || sprints.isError || project.isError) ? <ErrorState error={settings.error || members.error || sprints.error || project.error} retry={() => { void settings.refetch(); void members.refetch(); void sprints.refetch(); void project.refetch(); }}/> : <div className="metadata-card"><Skeleton rows={6}/></div>}</div></div>
  </article>;
}

export function IssueDetail({ issueKey, modal = false, createIssue, onClose }: { issueKey: string; modal?: boolean; createIssue: (options: CreateIssueOptions) => void; onClose?: () => void }) {
  const issue = useQuery(queries.issue(issueKey));
  return issue.isPending ? <Skeleton rows={7}/> : issue.isError ? <ErrorState error={issue.error} retry={() => void issue.refetch()}/> : <IssueDetailContent key={issueKey} issue={issue.data} modal={modal} createIssue={createIssue} onClose={onClose}/>;
}

export function IssueDialog({ issueKey, onClose, createIssue }: { issueKey: string; onClose: () => void; createIssue: (options: CreateIssueOptions) => void }) {
  return <Dialog title={issueKey} onClose={onClose} wide><IssueDetail issueKey={issueKey} modal onClose={onClose} createIssue={createIssue}/></Dialog>;
}

export function IssuePage() {
  const { issueKey = '' } = useParams();
  const workspace = useWorkspace();
  return <div className="page issue-full-page"><div className="card issue-full-card"><IssueDetail issueKey={issueKey.toUpperCase()} createIssue={workspace.createIssue}/></div></div>;
}
