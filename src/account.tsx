import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { api, auth, errorMessage, getData } from './api';
import { useAuth } from './auth';
import { queries } from './queries';
import type { User } from './types';
import { Avatar, Button, EmptyState, ErrorState, Field, Icon, Pagination, Skeleton, dateLabel, formResolver, useToast } from './ui';

const nameSchema = z.object({ name: z.string().trim().min(1, 'Enter your name.').max(120) });
const passwordSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password.').refine((value) => new TextEncoder().encode(value).length <= 72, 'Use at most 72 UTF-8 bytes.'), newPassword: z.string().min(8, 'Use at least 8 characters.').refine((value) => new TextEncoder().encode(value).length <= 72, 'Use at most 72 UTF-8 bytes.'), confirm: z.string() })
  .refine((fields) => fields.newPassword === fields.confirm, { path: ['confirm'], message: 'Passwords do not match.' });

export function AccountPage() {
  const user = useAuth().session!.user; const toast = useToast(); const client = useQueryClient(); const navigate = useNavigate();
  const [avatarPending, setAvatarPending] = useState(false); const input = useRef<HTMLInputElement>(null); const [profileError, setProfileError] = useState(''); const [passwordError, setPasswordError] = useState('');
  const profile = useForm<{ name: string }>({ defaultValues: { name: user.name }, resolver: formResolver(nameSchema) });
  const password = useForm<z.infer<typeof passwordSchema>>({ defaultValues: { currentPassword: '', newPassword: '', confirm: '' }, resolver: formResolver(passwordSchema) });
  async function updated(next: User) { auth.updateUser(next); await Promise.all([client.invalidateQueries({ queryKey: ['users'] }), client.invalidateQueries({ queryKey: ['members'] }), client.invalidateQueries({ queryKey: ['issues'] }), client.invalidateQueries({ queryKey: ['dashboard'] })]); }
  async function upload(file?: File) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) { toast('Choose a PNG, JPEG, GIF, or WebP image up to 2 MB.', 'error'); return; }
    setAvatarPending(true);
    try { const body = new FormData(); body.append('file', file); await updated(await getData<User>('/users/me/avatar', { method: 'POST', body })); toast('Avatar updated'); }
    catch (error) { toast(errorMessage(error), 'error'); }
    finally { setAvatarPending(false); if (input.current) input.current.value = ''; }
  }
  return <div className="page account-page"><header className="page-heading"><div><h1>Account settings</h1><p>Manage your profile and password.</p></div></header><div className="account-grid"><div className="card settings-card"><div className="settings-card-heading"><div><h2>Profile</h2><p>Update your name and profile image.</p></div></div><div className="account-avatar"><Avatar name={user.name} url={user.avatarUrl} size="large"/><div><strong>{user.name}</strong><small>PNG, JPEG, GIF, or WebP · up to 2 MB</small></div><Button className="secondary compact" icon="upload" disabled={avatarPending} onClick={() => input.current?.click()}>{avatarPending ? 'Uploading…' : 'Upload avatar'}</Button><input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" aria-label="Profile avatar" onChange={(event) => void upload(event.target.files?.[0])}/></div><form className="settings-form form-stack" onSubmit={profile.handleSubmit(async ({ name }) => { setProfileError(''); try { const next = await getData<User>('/users/me', { method: 'PATCH', body: { name } }); await updated(next); profile.reset({ name: next.name }); toast('Profile updated'); } catch (error) { setProfileError(errorMessage(error)); } })} noValidate>{profileError && <ErrorState error={new Error(profileError)}/>}<Field label="Full name" error={profile.formState.errors.name?.message}><input {...profile.register('name')}/></Field><Field label="Email address"><input value={user.email} disabled readOnly/></Field><div className="section-actions"><Button type="submit" className="primary" disabled={profile.formState.isSubmitting}>Save profile</Button></div></form></div>
    <div className="card settings-card"><div className="settings-card-heading"><div><h2>Change password</h2><p>Choose a new password for your account.</p></div></div><form className="settings-form form-stack" onSubmit={password.handleSubmit(async (fields) => { setPasswordError(''); try { await api('/auth/change-password', { method: 'POST', body: { currentPassword: fields.currentPassword, newPassword: fields.newPassword } }); auth.clearSession(); navigate('/login', { replace: true, state: { message: 'Password updated. Sign in with your new password.' } }); } catch (error) { setPasswordError(errorMessage(error)); } })} noValidate>{passwordError && <ErrorState error={new Error(passwordError)}/>}<Field label="Current password" error={password.formState.errors.currentPassword?.message}><input type="password" autoComplete="current-password" {...password.register('currentPassword')}/></Field><Field label="New password" error={password.formState.errors.newPassword?.message}><input type="password" autoComplete="new-password" {...password.register('newPassword')}/></Field><Field label="Confirm new password" error={password.formState.errors.confirm?.message}><input type="password" autoComplete="new-password" {...password.register('confirm')}/></Field><div className="section-actions"><Button type="submit" className="primary" disabled={password.formState.isSubmitting}>Change password</Button></div></form></div></div></div>;
}

export function AdminPage() {
  const current = useAuth().session!.user; const client = useQueryClient(); const toast = useToast(); const navigate = useNavigate();
  const [term, setTerm] = useState(''); const [query, setQuery] = useState(''); const [page, setPage] = useState(1); const [pending, setPending] = useState<string | null>(null);
  const users = useQuery({ ...queries.users(query, page, true), enabled: current.globalRole === 'admin' });
  if (current.globalRole !== 'admin') return <div className="page"><EmptyState title="Global administrator access required" icon="warning"/></div>;

  async function update(user: User, fields: Partial<Pick<User, 'globalRole' | 'isActive'>>) {
    setPending(user.id);
    try {
      const next = await getData<User>(`/admin/users/${user.id}`, { method: 'PATCH', body: fields });
      if (next.id === current.id) {
        if (!next.isActive) { auth.clearSession(); navigate('/login', { replace: true }); }
        else auth.updateUser(next);
      }
      await client.invalidateQueries({ queryKey: ['users'] }); toast('User updated');
    } catch (error) { toast(errorMessage(error), 'error'); }
    finally { setPending(null); }
  }
  return <div className="page admin-page"><header className="page-heading"><div><h1>User management</h1><p>Manage global roles and account access.</p></div></header><form className="project-toolbar" onSubmit={(event) => { event.preventDefault(); setQuery(term.trim()); setPage(1); }}><div className="input-with-icon"><Icon name="search"/><input aria-label="Search users" placeholder="Search name or email…" value={term} onChange={(event) => setTerm(event.target.value)}/></div><Button className="secondary" type="submit">Search</Button></form><div className="card settings-card"><div className="settings-card-heading"><h2>Users</h2></div>{users.isPending ? <Skeleton rows={6}/> : users.isError ? <ErrorState error={users.error} retry={() => void users.refetch()}/> : users.data.data.length ? <><div className="settings-rows">{users.data.data.map((user) => <div className="settings-row admin-user-row" key={user.id}><Avatar name={user.name} url={user.avatarUrl}/><div className="settings-row-main"><strong>{user.name}{user.id === current.id ? ' (you)' : ''}</strong><small>{user.email} · Joined {dateLabel(user.createdAt)}</small></div><span className={`sprint-state ${user.isActive ? 'active' : 'completed'}`}>{user.isActive ? 'Active' : 'Inactive'}</span><select aria-label={`Global role for ${user.name}`} value={user.globalRole} disabled={pending === user.id} onChange={(event) => void update(user, { globalRole: event.target.value as User['globalRole'] })}><option value="user">User</option><option value="admin">Admin</option></select><Button className={`secondary compact ${user.isActive ? 'danger-text' : ''}`} disabled={pending === user.id} onClick={() => { if (confirm(`${user.isActive ? 'Deactivate' : 'Activate'} ${user.name}?`)) void update(user, { isActive: !user.isActive }); }}>{user.isActive ? 'Deactivate' : 'Activate'}</Button></div>)}</div><Pagination {...users.data.pagination} setPage={setPage}/></> : <EmptyState icon="user" title="No matching users"/>}</div></div>;
}
