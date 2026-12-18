import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, auth, errorMessage } from './api';
import { Brand, Button, ErrorState, Field, Icon, Skeleton, formResolver } from './ui';

export function useAuth() {
  return useSyncExternalStore(auth.subscribe, auth.snapshot);
}

export function ProtectedRoutes() {
  const state = useAuth();
  const location = useLocation();
  if (state.status === 'loading') return <div className="boot-screen"><Brand/><Skeleton rows={3}/></div>;
  if (state.status === 'error') return <div className="boot-screen"><Brand/><ErrorState error={new Error(state.error)} retry={auth.retry}/></div>;
  if (!state.session) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }}/>;
  return <Outlet/>;
}

type Mode = 'login' | 'register' | 'forgot' | 'reset';
type AuthFields = { name: string; email: string; password: string; confirm: string };

const copy = {
  login: { title: 'Welcome back', subtitle: 'Sign in to continue to your workspace.', submit: 'Sign in' },
  register: { title: 'Create your account', subtitle: 'Set up your TaskForge workspace.', submit: 'Create account' },
  forgot: { title: 'Reset your password', subtitle: 'Enter the email address associated with your account.', submit: 'Request reset link' },
  reset: { title: 'Choose a new password', subtitle: 'Set a new password to regain access to your workspace.', submit: 'Update password' },
};

function validation(mode: Mode) {
  const password = z.string().min(mode === 'login' ? 1 : 8, mode === 'login' ? 'Enter your password.' : 'Use at least 8 characters.')
    .refine((value) => new TextEncoder().encode(value).length <= 72, 'Use at most 72 UTF-8 bytes.');
  return z.object({
    name: mode === 'register' ? z.string().trim().min(1, 'Enter your name.').max(120) : z.string(),
    email: mode === 'reset' ? z.string() : z.string().trim().email('Enter a valid email address.').max(254),
    password: mode === 'forgot' ? z.string() : password,
    confirm: z.string(),
  }).refine((fields) => mode !== 'reset' || fields.password === fields.confirm, { path: ['confirm'], message: 'Passwords do not match.' });
}

export function AuthPage({ mode }: { mode: Mode }) {
  const state = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [showPassword, setShowPassword] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error: boolean }>();
  const token = params.get('token') || '';
  const savedPath = (location.state as { from?: string } | null)?.from;
  const destination = mode === 'login' && savedPath?.startsWith('/') && !savedPath.startsWith('//') ? savedPath : '/';
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<AuthFields>({
    defaultValues: { name: '', email: '', password: '', confirm: '' }, resolver: formResolver(validation(mode)),
  });

  useEffect(() => {
    if (state.session && (mode === 'login' || mode === 'register')) navigate(destination, { replace: true });
  }, [state.session, mode, navigate, destination]);

  async function submit(fields: AuthFields) {
    setFeedback(undefined);
    try {
      if (mode === 'login' || mode === 'register') {
        await auth.signIn(mode, { email: fields.email, password: fields.password, ...(mode === 'register' && { name: fields.name }) });
        navigate(destination, { replace: true });
      } else if (mode === 'forgot') {
        const result = await api<{ data: { message: string } }>('/auth/forgot-password', { method: 'POST', body: { email: fields.email }, auth: false });
        setFeedback({ message: result.data.message, error: false });
      } else {
        await api<void>('/auth/reset-password', { method: 'POST', body: { token, password: fields.password }, auth: false });
        navigate('/login', { replace: true, state: { message: 'Password updated. Sign in with your new password.' } });
      }
    } catch (error) { setFeedback({ message: errorMessage(error), error: true }); }
  }

  const invalidReset = mode === 'reset' && !/^[A-Za-z0-9_-]{43}$/.test(token);
  const successMessage = (location.state as { message?: string } | null)?.message;
  const busy = isSubmitting || state.status === 'loading';

  return <main className="auth-layout">
    <section className="auth-form-side">
      <Link className="auth-brand" to="/login"><Brand/></Link>
      <div className="auth-form-wrap"><div className="auth-heading"><h1>{copy[mode].title}</h1><p>{copy[mode].subtitle}</p></div>
        {invalidReset ? <><ErrorState error={new Error('This reset link is invalid or expired.')}/><Link className="button primary full" to="/forgot-password">Request a new link</Link></> : <form onSubmit={handleSubmit(submit)} className="form-stack" noValidate>
          {successMessage && <div className="form-feedback success" role="status">{successMessage}</div>}
          {feedback && <div className={`form-feedback ${feedback.error ? 'error' : 'success'}`} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</div>}
          {state.status === 'error' && mode === 'login' && <ErrorState error={new Error(state.error)} retry={auth.retry}/>}
          {mode === 'register' && <Field label="Full name" error={errors.name?.message}><input {...register('name')} autoComplete="name" placeholder="Your name" aria-invalid={!!errors.name}/></Field>}
          {mode !== 'reset' && <Field label="Email address" error={errors.email?.message}><input {...register('email')} type="email" autoComplete="email" placeholder="name@example.com" aria-invalid={!!errors.email}/></Field>}
          {mode !== 'forgot' && <Field label={mode === 'reset' ? 'New password' : 'Password'} error={errors.password?.message}><div className="password-field"><input {...register('password')} type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder={mode === 'login' ? 'Enter your password' : 'At least 8 characters'} aria-invalid={!!errors.password}/><button type="button" className="password-toggle" title={showPassword ? 'Hide password' : 'Show password'} aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}><Icon name="eye"/></button></div></Field>}
          {mode === 'reset' && <Field label="Confirm password" error={errors.confirm?.message}><input {...register('confirm')} type={showPassword ? 'text' : 'password'} autoComplete="new-password" aria-invalid={!!errors.confirm}/></Field>}
          {mode === 'login' && <Link className="auth-forgot" to="/forgot-password">Forgot password?</Link>}
          <Button type="submit" className="primary full" disabled={busy}>{isSubmitting ? 'Please wait…' : copy[mode].submit}<Icon name="arrow" size={17}/></Button>
        </form>}
        <div className="auth-switch">{mode === 'login' ? <>New to TaskForge? <Link to="/register" state={location.state}>Create an account</Link></> : <>Already have an account? <Link to="/login" state={mode === 'register' ? location.state : undefined}>Sign in</Link></>}</div>
      </div>
      <div className="auth-footer">TaskForge</div>
    </section>
    <aside className="auth-art" aria-hidden="true"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="auth-art-content"><span className="auth-art-mark"><Icon name="layers" size={40}/></span><h2>A clear place for every piece of work.</h2><p>Projects, issues, and sprint progress, all in one workspace.</p><div className="art-board"><div><span/><i/><i/></div><div><span/><i/><i/><i/></div><div><span/><i/></div></div></div></aside>
  </main>;
}
