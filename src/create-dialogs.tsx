import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { getData, errorMessage } from './api';
import { useAuth } from './auth';
import { invalidateIssue, invalidateProjects, queries } from './queries';
import type { Issue, Kind, Project, Priority } from './types';
import { Button, Dialog, EmptyState, ErrorState, Field, Skeleton, formResolver, priorities, useOpenIssue, useToast } from './ui';

const projectSchema = z.object({ name: z.string().trim().min(1, 'Enter a project name.').max(120), key: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Use 2–10 letters or numbers, beginning with a letter.'), description: z.string().max(20000) });
type ProjectFields = z.infer<typeof projectSchema>;

export function CreateProjectDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ProjectFields>({ defaultValues: { name: '', key: '', description: '' }, resolver: formResolver(projectSchema) });
  async function submit(fields: ProjectFields) {
    setError('');
    try {
      const project = await getData<Project>('/projects', { method: 'POST', body: fields });
      queryClient.setQueryData<Project[]>(queries.projects().queryKey, (previous) => previous ? [...previous.filter((item) => item.id !== project.id), project].sort((a, b) => a.name.localeCompare(b.name)) : [project]);
      await invalidateProjects(queryClient);
      toast(`Created ${project.name}`);
      onClose();
      navigate(`/projects/${project.key}`);
    } catch (failure) { setError(errorMessage(failure)); }
  }
  return <Dialog title="Create a project" subtitle="Set up a place for your team’s issues and work." onClose={onClose}>
    <form className="form-stack" onSubmit={handleSubmit(submit)} noValidate>
      {error && <ErrorState error={new Error(error)}/>}
      <Field label="Project name" error={errors.name?.message}><input {...register('name')} placeholder="Website refresh" autoFocus aria-invalid={!!errors.name}/></Field>
      <Field label="Project key" hint="Used in issue keys, such as WEB-12." error={errors.key?.message}><input {...register('key')} placeholder="WEB" maxLength={10} className="uppercase-input" aria-invalid={!!errors.key}/></Field>
      <Field label="Description" error={errors.description?.message}><textarea {...register('description')} rows={4} placeholder="What is this project about?"/></Field>
      <div className="dialog-actions"><Button className="secondary" onClick={onClose}>Cancel</Button><Button type="submit" className="primary" disabled={isSubmitting}>{isSubmitting ? 'Creating…' : 'Create project'}</Button></div>
    </form>
  </Dialog>;
}

export type CreateIssueOptions = { projectKey?: string; parentId?: string; parentTitle?: string; kind?: Kind; typeId?: string; sprintId?: string | null; statusId?: string };

const issueSchema = z.object({
  projectKey: z.string().min(1, 'Choose a project.'), typeId: z.string().min(1, 'Choose an issue type.'), statusId: z.string(),
  title: z.string().trim().min(1, 'Enter a title.').max(250), description: z.string().max(100000),
  priority: z.enum(['lowest', 'low', 'medium', 'high', 'highest']), assigneeId: z.string(), storyPoints: z.string().refine((value) => !value || /^\d{1,4}$/.test(value) && Number(value) <= 1000, 'Enter 0–1000 story points.'),
});
type IssueFields = z.infer<typeof issueSchema>;

export function CreateIssueDialog({ initial, onClose }: { initial?: CreateIssueOptions; onClose: () => void }) {
  const projects = useQuery(queries.projects());
  const preferred = useQuery(queries.project(initial?.projectKey || ''));
  const auth = useAuth();
  const client = useQueryClient();
  const toast = useToast();
  const openIssue = useOpenIssue();
  const [error, setError] = useState('');
  const { register, watch, setValue, getValues, handleSubmit, formState: { errors, isSubmitting } } = useForm<IssueFields>({
    defaultValues: { projectKey: initial?.projectKey || '', typeId: initial?.typeId || '', statusId: initial?.statusId || '', title: '', description: '', priority: 'medium', assigneeId: '', storyPoints: '' }, resolver: formResolver(issueSchema),
  });
  const key = watch('projectKey');
  const settings = useQuery(queries.settings(key));
  const members = useQuery(queries.members(key));
  const choices = [...(projects.data ?? [])];
  if (preferred.data && !choices.some((project) => project.id === preferred.data.id)) choices.push(preferred.data);
  const writable = choices.filter((project) => !project.isArchived && (project.role !== 'viewer' || auth.session?.user.globalRole === 'admin') && (!initial?.parentId || project.key === initial.projectKey));
  const availableTypes = settings.data?.issueTypes.filter((type) => !initial?.kind || type.kind === initial.kind) ?? [];
  const workflow = settings.data?.workflows.find((workflow) => workflow.statuses.some((status) => status.id === initial?.statusId)) ?? settings.data?.workflows.find((workflow) => workflow.isDefault);
  const statuses = workflow?.statuses ?? [];

  useEffect(() => {
    if (!key && writable.length) setValue('projectKey', writable[0].key);
  }, [key, writable, setValue]);
  useEffect(() => {
    if (!settings.data) return;
    if (!availableTypes.some((type) => type.id === getValues('typeId'))) setValue('typeId', (availableTypes.find((type) => type.key === 'task') ?? availableTypes[0])?.id ?? '');
    if (!statuses.some((status) => status.id === getValues('statusId'))) setValue('statusId', (statuses.find((status) => status.category === 'todo') ?? statuses[0])?.id ?? '');
  }, [settings.data, availableTypes, statuses, setValue, getValues]);

  async function submit(fields: IssueFields) {
    setError('');
    try {
      const entry = await getData<Issue>('/issues', { method: 'POST', body: { projectKey: fields.projectKey, typeId: fields.typeId, title: fields.title, description: fields.description,
        priority: fields.priority, ...(fields.statusId && { statusId: fields.statusId }), assigneeId: fields.assigneeId || null,
        storyPoints: fields.storyPoints === '' ? null : Number(fields.storyPoints), ...(initial?.parentId && { parentId: initial.parentId }), ...(initial?.sprintId !== undefined && { sprintId: initial.sprintId }),
      } });
      await invalidateIssue(client);
      toast(`Created ${entry.issueKey}`);
      onClose();
      if (!initial?.parentId) openIssue(entry.issueKey);
    } catch (failure) { setError(errorMessage(failure)); }
  }

  const projectInput = register('projectKey');
  const unavailable = !!projects.data && !writable.length;

  return <Dialog title={initial?.kind === 'subtask' ? 'Create a subtask' : 'Create an issue'} subtitle={initial?.parentTitle ? `Under ${initial.parentTitle}` : undefined} onClose={onClose}>
    {projects.isPending ? <Skeleton/> : projects.isError ? <ErrorState error={projects.error} retry={() => void projects.refetch()}/> : unavailable ? <EmptyState title="Create a project first" text="Choose or create a project where you can add issues." action={<Link to="/projects" className="button primary" onClick={onClose}>Go to projects</Link>}/> : <form className="form-stack" onSubmit={handleSubmit(submit)} noValidate>
      {error && <ErrorState error={new Error(error)}/>}
      <Field label="Project" error={errors.projectKey?.message}><select {...projectInput} onChange={(event) => { void projectInput.onChange(event); setValue('typeId', ''); setValue('statusId', ''); setValue('assigneeId', ''); }} aria-invalid={!!errors.projectKey}><option value="">Choose a project</option>{writable.map((project) => <option key={project.id} value={project.key}>{project.name} ({project.key})</option>)}</select></Field>
      <div className="form-grid"><Field label="Issue type" error={errors.typeId?.message}><select {...register('typeId')} aria-invalid={!!errors.typeId}><option value="">Choose issue type</option>{availableTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</select></Field><Field label="Status"><select {...register('statusId')}><option value="">Default status</option>{statuses.map((status) => <option key={status.id} value={status.id}>{status.name}</option>)}</select></Field></div>
      {settings.isError && <ErrorState error={settings.error} retry={() => void settings.refetch()}/>}
      <Field label="Title" error={errors.title?.message}><input {...register('title')} placeholder="What needs to be done?" autoFocus aria-invalid={!!errors.title}/></Field>
      <Field label="Description" error={errors.description?.message}><textarea {...register('description')} rows={4} placeholder="Add context or requirements"/></Field>
      <div className="form-grid"><Field label="Priority"><select {...register('priority')}>{priorities.map((priority: Priority) => <option value={priority} key={priority}>{priority[0].toUpperCase() + priority.slice(1)}</option>)}</select></Field><Field label="Assignee"><select {...register('assigneeId')}><option value="">Unassigned</option>{members.data?.filter((member) => member.isActive).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</select></Field></div>
      <Field label="Story points" error={errors.storyPoints?.message}><input {...register('storyPoints')} type="number" min={0} max={1000} placeholder="Unestimated" aria-invalid={!!errors.storyPoints}/></Field>
      <div className="dialog-actions"><Button className="secondary" onClick={onClose}>Cancel</Button><Button type="submit" className="primary" disabled={isSubmitting || settings.isPending}>{isSubmitting ? 'Creating…' : 'Create issue'}</Button></div>
    </form>}
  </Dialog>;
}
