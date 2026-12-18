import { useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { api, download, errorMessage, getData } from './api';
import { invalidateIssue } from './queries';
import type { Attachment, Comment, HistoryEvent, Issue, IssueLink, LinkType, Member, Page, ProjectSettings, Sprint, Worklog } from './types';
import { Avatar, Button, EmptyState, ErrorState, Field, Icon, IconButton, IssueAnchor, Pagination, Skeleton, formResolver, historyField, humanize, timeLabel, useToast } from './ui';

export function useIssueAction(issueKey: string, sections?: string[]) {
  const client = useQueryClient();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const run = async (operation: () => Promise<unknown>, message: string) => {
    setPending(true);
    try {
      await operation();
      await invalidateIssue(client, issueKey, sections);
      toast(message);
      return true;
    } catch (error) { toast(errorMessage(error), 'error'); return false; }
    finally { setPending(false); }
  };
  return { pending, run };
}

const commentSchema = z.object({ body: z.string().trim().min(1, 'Write a comment.').max(20000) });
type CommentFields = z.infer<typeof commentSchema>;

function CommentComposer({ members, initial = '', onSubmit, onCancel, label = 'Add comment' }: { members: Member[]; initial?: string; onSubmit: (body: string) => Promise<boolean>; onCancel?: () => void; label?: string }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const suggestionId = useId();
  const [cursor, setCursor] = useState(initial.length);
  const [selected, setSelected] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const { register, watch, setValue, reset, handleSubmit, formState: { errors, isSubmitting } } = useForm<CommentFields>({ defaultValues: { body: initial }, resolver: formResolver(commentSchema) });
  const body = watch('body');
  const match = body.slice(0, cursor).match(/(?:^|\s)@([^\s]*)$/);
  const term = match?.[1].toLowerCase();
  const suggestions = term !== undefined && !dismissed ? members.filter((member) => member.isActive && `${member.name} ${member.email}`.toLowerCase().includes(term)).slice(0, 6) : [];
  const input = register('body');

  function mention(member: Member) {
    if (!match) return;
    const start = cursor - match[1].length - 1;
    const text = `@${member.email} `;
    setValue('body', body.slice(0, start) + text + body.slice(cursor), { shouldValidate: true, shouldDirty: true });
    setCursor(start + text.length);
    setDismissed(true);
    requestAnimationFrame(() => { ref.current?.focus(); ref.current?.setSelectionRange(start + text.length, start + text.length); });
  }

  return <form className="comment-form" onSubmit={handleSubmit(async ({ body }) => { if (await onSubmit(body)) { reset({ body: '' }); setDismissed(true); } })} noValidate>
    <div className="mention-area"><Field label={initial ? 'Edit comment' : 'Write a comment'} error={errors.body?.message}>
      <textarea {...input} ref={(node) => { ref.current = node; input.ref(node); }} rows={3} placeholder="Share an update, or type @ to mention someone…" aria-invalid={!!errors.body} aria-autocomplete="list" aria-controls={suggestions.length ? suggestionId : undefined} aria-activedescendant={suggestions.length ? `${suggestionId}-${selected % suggestions.length}` : undefined} onChange={(event) => { void input.onChange(event); setCursor(event.target.selectionStart); setSelected(0); setDismissed(false); }} onSelect={(event) => setCursor(event.currentTarget.selectionStart)} onKeyDown={(event) => {
        if (!suggestions.length) return;
        if (event.key === 'Escape') { event.stopPropagation(); setDismissed(true); }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setSelected((index) => (index + (event.key === 'ArrowDown' ? 1 : -1) + suggestions.length) % suggestions.length); }
        if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); mention(suggestions[selected % suggestions.length]); }
      }}/></Field>
      {!!suggestions.length && <div className="mention-suggestions" id={suggestionId} role="listbox" aria-label="Mention a member">{suggestions.map((member, index) => <button type="button" key={member.id} role="option" id={`${suggestionId}-${index}`} tabIndex={-1} aria-selected={index === selected % suggestions.length} className={index === selected ? 'selected' : ''} onMouseDown={(event) => event.preventDefault()} onClick={() => mention(member)}><Avatar name={member.name} url={member.avatarUrl} size="small"/><span><strong>{member.name}</strong><small>{member.email}</small></span></button>)}</div>}
    </div><div className="section-actions">{onCancel && <Button className="secondary compact" onClick={onCancel}>Cancel</Button>}<Button className="primary compact" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : label}</Button></div>
  </form>;
}

function Comments({ issue, members, userId, editable, admin }: { issue: Issue; members: Member[]; userId: string; editable: boolean; admin: boolean }) {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<string | null>(null);
  const path = `/issues/${issue.issueKey}/comments`;
  const query = useQuery({ queryKey: ['issue', issue.issueKey, 'comments', page], queryFn: ({ signal }) => api<Page<Comment>>(`${path}?page=${page}&limit=10`, { signal }) });
  const action = useIssueAction(issue.issueKey, ['comments']);
  return <div className="activity-content">{editable && <CommentComposer members={members} onSubmit={(body) => action.run(() => getData(path, { method: 'POST', body: { body } }), 'Comment added')}/>}
    {query.isPending ? <Skeleton/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : <>{query.data.data.length ? <div className="comment-list">{query.data.data.map((comment) => <article className="comment" key={comment.id}><Avatar name={comment.authorName} url={members.find((member) => member.id === comment.authorId)?.avatarUrl}/><div className="comment-body"><div className="comment-meta"><strong>{comment.authorName || 'Former user'}</strong><span>{timeLabel(comment.createdAt)}{comment.editedAt ? ' · Edited' : ''}</span>{editable && (comment.authorId === userId || admin) && <div className="item-actions"><IconButton icon="edit" label="Edit comment" onClick={() => setEditing(comment.id)}/><IconButton icon="trash" label="Delete comment" disabled={action.pending} onClick={() => { if (confirm('Delete this comment?')) void action.run(() => api(`${path}/${comment.id}`, { method: 'DELETE' }), 'Comment deleted'); }}/></div>}</div>
      {editing === comment.id ? <CommentComposer members={members} initial={comment.body} label="Save comment" onCancel={() => setEditing(null)} onSubmit={async (body) => { const saved = await action.run(() => getData(`${path}/${comment.id}`, { method: 'PATCH', body: { body } }), 'Comment updated'); if (saved) setEditing(null); return saved; }}/> : <p className="comment-text">{comment.body}</p>}</div></article>)}</div> : <EmptyState icon="comment" title="No comments yet" text="Start the conversation on this issue."/>}{query.data.pagination.totalPages > 1 && <Pagination {...query.data.pagination} setPage={setPage}/>}</>}
  </div>;
}

const worklogSchema = z.object({ minutes: z.string().regex(/^\d+$/, 'Enter whole minutes.').refine((value) => Number(value) > 0 && Number(value) <= 2147483647, 'Enter a positive number of minutes.'), description: z.string().max(20000), loggedAt: z.string().refine((value) => value === '' || Number.isFinite(Date.parse(value)), 'Enter a valid date and time.') });
type WorklogFields = z.infer<typeof worklogSchema>;

function localDateTime(value: string) {
  const time = new Date(value);
  return new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function WorklogForm({ initial, onSave, onCancel }: { initial?: Worklog; onSave: (fields: { minutes: number; description: string; loggedAt?: string }) => Promise<boolean>; onCancel: () => void }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<WorklogFields>({ defaultValues: { minutes: initial ? String(initial.minutes) : '', description: initial?.description || '', loggedAt: initial ? localDateTime(initial.loggedAt) : '' }, resolver: formResolver(worklogSchema) });
  return <form className="embedded-form form-stack" onSubmit={handleSubmit(async (fields) => { if (await onSave({ minutes: Number(fields.minutes), description: fields.description, ...(fields.loggedAt && { loggedAt: new Date(fields.loggedAt).toISOString() }) })) onCancel(); })} noValidate>
    <div className="form-grid"><Field label="Minutes" error={errors.minutes?.message}><input {...register('minutes')} type="number" min={1} placeholder="30"/></Field><Field label="Logged at" error={errors.loggedAt?.message}><input {...register('loggedAt')} type="datetime-local"/></Field></div><Field label="Description" error={errors.description?.message}><textarea {...register('description')} rows={2} placeholder="Work completed"/></Field><div className="section-actions"><Button className="secondary compact" onClick={onCancel}>Cancel</Button><Button type="submit" className="primary compact" disabled={isSubmitting}>{initial ? 'Save time entry' : 'Log time'}</Button></div>
  </form>;
}

function Worklogs({ issue, editable, admin, userId }: { issue: Issue; editable: boolean; admin: boolean; userId: string }) {
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Worklog | 'new' | null>(null);
  const path = `/issues/${issue.issueKey}/worklogs`;
  const query = useQuery({ queryKey: ['issue', issue.issueKey, 'worklogs', page], queryFn: ({ signal }) => api<Page<Worklog> & { totalMinutes: number }>(`${path}?page=${page}&limit=10`, { signal }) });
  const action = useIssueAction(issue.issueKey, ['worklogs']);
  const total = query.data?.totalMinutes ?? 0;
  return <div className="activity-content"><div className="worklog-summary"><div><small>Total time logged</small><strong>{Math.floor(total / 60)}h {total % 60}m</strong></div>{editable && !editing && <Button className="secondary compact" icon="plus" onClick={() => setEditing('new')}>Log time</Button>}</div>
    {editing && <WorklogForm key={editing === 'new' ? 'new' : editing.id} initial={editing === 'new' ? undefined : editing} onCancel={() => setEditing(null)} onSave={(fields) => action.run(() => getData(editing === 'new' ? path : `${path}/${editing.id}`, { method: editing === 'new' ? 'POST' : 'PATCH', body: fields }), 'Time entry saved')}/>}
    {query.isPending ? <Skeleton/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : <>{query.data.data.length ? <ul className="detail-list">{query.data.data.map((log) => <li key={log.id}><Icon name="clock"/><div className="detail-list-main"><strong>{log.minutes} min · {log.userName || 'Former user'}</strong><small>{timeLabel(log.loggedAt)}{log.description ? ` · ${log.description}` : ''}</small></div>{editable && (log.userId === userId || admin) && <><IconButton icon="edit" label="Edit time entry" onClick={() => setEditing(log)}/><IconButton icon="trash" label="Delete time entry" disabled={action.pending} onClick={() => { if (confirm('Delete this time entry?')) void action.run(() => api(`${path}/${log.id}`, { method: 'DELETE' }), 'Time entry deleted'); }}/></>}</li>)}</ul> : <EmptyState icon="clock" title="No time logged"/>}{query.data.pagination.totalPages > 1 && <Pagination {...query.data.pagination} setPage={setPage}/>}</>}
  </div>;
}

type HistoryNames = { settings?: ProjectSettings; members: Member[]; sprints: Sprint[] };

const emptyHistoryValues: Record<string, string> = {
  status_id: 'No status', assignee_id: 'Unassigned', reporter_id: 'No reporter', sprint_id: 'Backlog',
  parent_id: 'No parent', start_date: 'No start date', due_date: 'No due date', story_points: 'Not estimated',
  resolution: 'Unresolved', resolved_at: 'Not resolved', description: 'Empty description', labels: 'None',
};

function readableValue(field: string, value: unknown, names: HistoryNames): string {
  if (value === null || value === undefined || value === '') return emptyHistoryValues[field] ?? 'Not set';
  const id = String(value);
  if (field === 'status_id') return names.settings?.workflows.flatMap((workflow) => workflow.statuses).find((status) => status.id === id)?.name ?? `Status #${id} (unavailable)`;
  if (field === 'type_id') return names.settings?.issueTypes.find((type) => type.id === id)?.name ?? `Issue type #${id}`;
  if (field === 'assignee_id' || field === 'reporter_id') return names.members.find((member) => member.id === id)?.name ?? `User #${id}`;
  if (field === 'sprint_id') return names.sprints.find((sprint) => sprint.id === id)?.name ?? `Sprint #${id} (unavailable)`;
  if (field === 'status_category') return id === 'todo' ? 'To do' : humanize(id);
  if (field === 'priority') return humanize(id);
  if (field === 'labels' && Array.isArray(value)) return value.map((labelId) => names.settings?.labels.find((label) => label.id === String(labelId))?.name ?? `Label #${labelId}`).join(', ') || 'None';
  if (field === 'description' && typeof value === 'string') return new DOMParser().parseFromString(value, 'text/html').body.textContent?.trim().slice(0, 180) || 'Empty description';
  if (typeof value === 'object') {
    const item = value as Record<string, unknown>;
    if (field === 'comment' && typeof item.body === 'string') return item.body.slice(0, 180);
    if (field === 'worklog' && typeof item.minutes === 'number') return `${item.minutes} minutes${item.description ? ` · ${String(item.description).slice(0, 140)}` : ''}`;
    if (field === 'attachment' && typeof item.fileName === 'string') return item.fileName;
    if (field === 'link' && typeof item.issueKey === 'string') return `${item.linkType || 'Related to'} ${item.issueKey}`;
    if (item.id) return `Entry ${item.id}`;
  }
  return id.slice(0, 180);
}

const activityActions: Record<string, { add: string; remove: string; edit: string }> = {
  attachment: { add: 'added an attachment', remove: 'removed an attachment', edit: 'updated an attachment' },
  comment: { add: 'added a comment', remove: 'removed a comment', edit: 'edited a comment' },
  worklog: { add: 'logged time', remove: 'removed a time entry', edit: 'edited a time entry' },
  link: { add: 'linked an issue', remove: 'removed an issue link', edit: 'updated an issue link' },
};

function HistoryEntry({ event, names }: { event: HistoryEvent; names: HistoryNames }) {
  const oldValue = event.oldLabel ?? readableValue(event.field, event.oldValue, names);
  const newValue = event.newLabel ?? readableValue(event.field, event.newValue, names);
  const actions = activityActions[event.field];
  const added = event.oldValue == null && event.newValue != null;
  const removed = event.oldValue != null && event.newValue == null;
  let action = `changed ${historyField(event.field)}`;
  if (event.field === 'created') action = event.newLabel ? `created the issue in ${event.newLabel}` : 'created the issue';
  else if (event.field === 'rank') action = 'reordered the issue';
  else if (actions) action = added ? actions.add : removed ? actions.remove : actions.edit;
  return <li><span className="history-dot"/><div><strong>{event.userName || 'Former user'}</strong> {action}<small>{timeLabel(event.createdAt)}</small>
    {event.field !== 'created' && event.field !== 'rank' && <div className="history-diff">{actions && (added || removed) ? <span>{added ? newValue : oldValue}</span> : <><span>{oldValue}</span><Icon name="arrow" size={14}/><span>{newValue}</span></>}</div>}
  </div></li>;
}

function History({ issue, names }: { issue: Issue; names: HistoryNames }) {
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ['issue', issue.issueKey, 'history', 'activity', page], queryFn: ({ signal }) => api<Page<HistoryEvent>>(`/issues/${issue.issueKey}/history?page=${page}&limit=15&view=activity`, { signal }) });
  if (query.isPending) return <Skeleton/>;
  if (query.isError) return <ErrorState error={query.error} retry={() => void query.refetch()}/>;
  return <div className="activity-content">{query.data.data.length ? <ul className="history-list">{query.data.data.map(event => <HistoryEntry key={event.id} event={event} names={names}/>)}</ul> : <EmptyState icon="clock" title="No activity yet"/>}{query.data.pagination.totalPages > 1 && <Pagination {...query.data.pagination} setPage={setPage}/>}</div>;
}

export function IssueActivity({ issue, members, settings, sprints, editable, admin, userId }: { issue: Issue; members: Member[]; settings?: ProjectSettings; sprints: Sprint[]; editable: boolean; admin: boolean; userId: string }) {
  const [tab, setTab] = useState<'comments' | 'worklogs' | 'history'>('comments');
  const id = useId();
  const tabs = ['comments', 'worklogs', 'history'] as const;
  return <section className="issue-section"><h3>Activity</h3><div className="activity-tabs" role="tablist" aria-label="Issue activity">{tabs.map((item) => <button key={item} role="tab" id={`${id}-${item}`} aria-controls={`${id}-panel`} aria-selected={tab === item} tabIndex={tab === item ? 0 : -1} type="button" className={tab === item ? 'active' : ''} onClick={() => setTab(item)} onKeyDown={(event) => {
    const index = tabs.indexOf(item);
    const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); setTab(tabs[next]); document.getElementById(`${id}-${tabs[next]}`)?.focus();
  }}>{item === 'worklogs' ? 'Work log' : humanize(item)}</button>)}</div><div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`}>{tab === 'comments' ? <Comments issue={issue} members={members} editable={editable} admin={admin} userId={userId}/> : tab === 'worklogs' ? <Worklogs issue={issue} editable={editable} admin={admin} userId={userId}/> : <History issue={issue} names={{ settings, members, sprints }}/>}</div></section>;
}

const linkSchema = z.object({ targetKey: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,9}-[1-9][0-9]*$/, 'Enter an issue key such as WEB-12.'), linkType: z.enum(['blocks', 'is blocked by', 'relates to', 'duplicates']) });
type LinkFields = z.infer<typeof linkSchema>;

function relationship(type: LinkType, direction: IssueLink['direction']) {
  if (direction === 'incoming') {
    if (type === 'blocks') return 'is blocked by';
    if (type === 'is blocked by') return 'blocks';
    if (type === 'duplicates') return 'is duplicated by';
  }
  return type;
}

export function IssueLinks({ issue, editable }: { issue: Issue; editable: boolean }) {
  const [adding, setAdding] = useState(false);
  const path = `/issues/${issue.issueKey}/links`;
  const query = useQuery({ queryKey: ['issue', issue.issueKey, 'links'], queryFn: ({ signal }) => getData<IssueLink[]>(path, { signal }) });
  const action = useIssueAction(issue.issueKey, ['links']);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<LinkFields>({ defaultValues: { targetKey: '', linkType: 'relates to' }, resolver: formResolver(linkSchema) });
  return <section className="issue-section"><div className="section-heading"><h3>Linked issues</h3>{editable && !adding && <Button className="quiet compact" icon="plus" onClick={() => setAdding(true)}>Add link</Button>}</div>
    {adding && <form className="embedded-form form-stack" onSubmit={handleSubmit(async (fields) => { if (await action.run(() => getData(path, { method: 'POST', body: fields }), 'Issue linked')) { reset(); setAdding(false); } })} noValidate><div className="form-grid"><Field label="Relationship"><select {...register('linkType')}><option value="relates to">Relates to</option><option value="blocks">Blocks</option><option value="is blocked by">Is blocked by</option><option value="duplicates">Duplicates</option></select></Field><Field label="Issue key" error={errors.targetKey?.message}><input {...register('targetKey')} placeholder={`${issue.projectKey}-12`}/></Field></div><div className="section-actions"><Button className="secondary compact" onClick={() => setAdding(false)}>Cancel</Button><Button className="primary compact" type="submit" disabled={isSubmitting}>Link issue</Button></div></form>}
    {query.isPending ? <Skeleton rows={2}/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : query.data.length ? <ul className="detail-list">{query.data.map((relation) => <li key={relation.id}><Icon name="link"/><div className="detail-list-main"><small>{humanize(relationship(relation.linkType, relation.direction))}</small><IssueAnchor issueKey={relation.issueKey} className="detail-link"><span>{relation.issueKey}</span> {relation.title}</IssueAnchor></div>{editable && <IconButton icon="trash" label="Remove link" disabled={action.pending} onClick={() => { if (confirm('Remove this issue link?')) void action.run(() => api(`${path}/${relation.id}`, { method: 'DELETE' }), 'Link removed'); }}/>}</li>)}</ul> : <p className="muted small-text">No linked issues.</p>}
  </section>;
}

function fileSize(size: number) { return size >= 1024 * 1024 ? `${(size / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`; }
const acceptedMimes = 'image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/csv';

export function IssueAttachments({ issue, editable, admin, userId }: { issue: Issue; editable: boolean; admin: boolean; userId: string }) {
  const path = `/issues/${issue.issueKey}/attachments`;
  const query = useQuery({ queryKey: ['issue', issue.issueKey, 'attachments'], queryFn: ({ signal }) => getData<Attachment[]>(path, { signal }) });
  const action = useIssueAction(issue.issueKey, ['attachments']);
  const toast = useToast();
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const client = useQueryClient();

  async function uploadFiles(files: File[]) {
    if (!files.length || uploading) return;
    setUploading(true);
    let uploaded = 0;
    try {
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) { toast(`${file.name} exceeds 10 MB.`, 'error'); continue; }
        try { const form = new FormData(); form.append('file', file); await getData(path, { method: 'POST', body: form }); uploaded++; }
        catch (error) { toast(`${file.name}: ${errorMessage(error)}`, 'error'); }
      }
      if (uploaded) { await invalidateIssue(client, issue.issueKey, ['attachments']); toast(`${uploaded} ${uploaded === 1 ? 'file' : 'files'} uploaded`); }
    } finally { setUploading(false); }
  }

  return <section className="issue-section"><div className="section-heading"><h3>Attachments</h3></div>{editable && <label className={`drop-area ${dragging ? 'dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); void uploadFiles(Array.from(event.dataTransfer.files)); }}><Icon name="upload" size={22}/><span>{uploading ? 'Uploading…' : <>Drop files here or <strong>browse files</strong></>}</span><small>Up to 10 MB per file</small><input type="file" multiple accept={acceptedMimes} disabled={uploading} className="sr-only" aria-label="Upload attachments" onChange={(event) => { void uploadFiles(Array.from(event.target.files ?? [])); event.target.value = ''; }}/></label>}
    {query.isPending ? <Skeleton rows={2}/> : query.isError ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : query.data.length ? <ul className="detail-list attachments-list">{query.data.map((file) => <li key={file.id}><Icon name="file" size={21}/><div className="detail-list-main"><strong>{file.fileName}</strong><small>{fileSize(file.size)} · {timeLabel(file.createdAt)}</small></div><IconButton icon="download" label={`Download ${file.fileName}`} onClick={() => { void download(`${path}/${file.id}`, file.fileName).catch((error) => toast(errorMessage(error), 'error')); }}/>{editable && (admin || file.uploaderId === userId) && <IconButton icon="trash" label={`Delete ${file.fileName}`} disabled={action.pending} onClick={() => { if (confirm(`Delete ${file.fileName}?`)) void action.run(() => api(`${path}/${file.id}`, { method: 'DELETE' }), 'Attachment deleted'); }}/>}</li>)}</ul> : !editable && <p className="muted small-text">No attachments.</p>}
  </section>;
}
