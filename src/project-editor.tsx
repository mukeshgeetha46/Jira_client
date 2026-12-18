import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { errorMessage, getData } from './api';
import { invalidateIssue, invalidateProjects } from './queries';
import type { Category, IssueType, Kind, Label, Status, Workflow } from './types';
import { Button, Dialog, Field, formResolver, humanize, useToast } from './ui';

export function useProjectOperation(key: string) {
  const client = useQueryClient(); const toast = useToast(); const [pending, setPending] = useState(false);
  async function execute(operation: () => Promise<unknown>, message: string) {
    setPending(true);
    try {
      await operation();
      await Promise.all([invalidateProjects(client), client.invalidateQueries({ queryKey: ['project', key] }), client.invalidateQueries({ queryKey: ['project-settings', key] }), client.invalidateQueries({ queryKey: ['members', key] }), invalidateIssue(client)]);
      toast(message); return true;
    } catch (error) { toast(errorMessage(error), 'error'); return false; }
    finally { setPending(false); }
  }
  return { pending, execute };
}

export type Editor = { kind: 'type'; item?: IssueType } | { kind: 'status'; workflow: Workflow; item?: Status } | { kind: 'label'; item?: Label };
type EditorFields = { name: string; key: string; kind: Kind; category: Category; color: string };
export function SettingsEditor({ keyValue, editor, close, column = false, onSaved }: { keyValue: string; editor: Editor; close: () => void; column?: boolean; onSaved?: () => void }) {
  const operation = useProjectOperation(keyValue);
  const item = editor.item;
  const schema = z.object({ name: z.string().trim().min(1, 'Enter a name.').max(80), key: z.string(), kind: z.enum(['epic', 'standard', 'subtask']), category: z.enum(['todo', 'in_progress', 'done']), color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Choose a color.') })
    .refine((fields) => editor.kind !== 'type' || !!item || /^[a-z][a-z0-9_-]{0,39}$/.test(fields.key), { path: ['key'], message: 'Use lowercase letters, numbers, underscores or hyphens.' });
  const form = useForm<EditorFields>({ defaultValues: { name: item?.name ?? '', key: editor.kind === 'type' ? editor.item?.key ?? '' : '', kind: editor.kind === 'type' ? editor.item?.kind ?? 'standard' : 'standard', category: editor.kind === 'status' ? editor.item?.category ?? (column ? 'in_progress' : 'todo') : 'todo', color: editor.kind === 'label' ? editor.item?.color ?? '#176b57' : '#176b57' }, resolver: formResolver(schema) });
  const collection = editor.kind === 'type' ? 'issue-types' : editor.kind === 'status' ? 'statuses' : 'labels';
  const word = editor.kind === 'type' ? 'issue type' : column ? 'column' : editor.kind;
  async function submit(fields: EditorFields) {
    const body = editor.kind === 'type' ? (item ? { name: fields.name } : { name: fields.name, key: fields.key, kind: fields.kind }) : editor.kind === 'status' ? { name: fields.name, category: fields.category, ...(!item && { workflowId: editor.workflow.id }) } : { name: fields.name, color: fields.color };
    if (await operation.execute(() => getData(`/projects/${keyValue}/settings/${collection}${item ? `/${item.id}` : ''}`, { method: item ? 'PATCH' : 'POST', body }), `${humanize(word)} ${item ? 'updated' : 'created'}`)) {
      close();
      onSaved?.();
    }
  }
  return <Dialog title={`${item ? 'Edit' : 'Add'} ${word}`} onClose={close}><form className="form-stack" onSubmit={form.handleSubmit(submit)} noValidate><Field label={column ? "Column title" : "Name"} error={form.formState.errors.name?.message}><input {...form.register('name')} placeholder={column ? 'e.g. QA review' : undefined} autoFocus/></Field>{editor.kind === 'type' && !item && <><Field label="Type key" error={form.formState.errors.key?.message}><input {...form.register('key')} placeholder="design-review"/></Field><Field label="Hierarchy"><select {...form.register('kind')}><option value="standard">Standard issue</option><option value="epic">Epic</option><option value="subtask">Subtask</option></select></Field></>}{editor.kind === 'status' && <Field label="Status category"><select {...form.register('category')}><option value="todo">To do</option><option value="in_progress">In progress</option><option value="done">Done</option></select></Field>}{editor.kind === 'label' && <Field label="Color" error={form.formState.errors.color?.message}><input type="color" {...form.register('color')}/></Field>}<div className="dialog-actions"><Button className="secondary" onClick={close}>Cancel</Button><Button className="primary" type="submit" disabled={operation.pending || form.formState.isSubmitting}>{item ? 'Save changes' : `Add ${word}`}</Button></div></form></Dialog>;
}

