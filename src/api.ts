import type { Page, User } from './types';

export interface Session { user: User; accessToken: string }
type AuthSnapshot = { status: 'loading' | 'authenticated' | 'anonymous' | 'error'; session: Session | null; error?: string };

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong. Try again.';

let snapshot: AuthSnapshot = { status: 'loading', session: null };
let generation = 0;
let refreshing: Promise<Session | null> | null = null;
const subscribers = new Set<() => void>();
const sessionChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('taskforge-session');

function publish(next: AuthSnapshot) {
  snapshot = next;
  subscribers.forEach((listener) => listener());
}

function publishSession(session: Session | null) {
  publish({ status: session ? 'authenticated' : 'anonymous', session });
  sessionChannel?.postMessage(session);
}

sessionChannel?.addEventListener('message', ({ data }: MessageEvent<Session | null>) => {
  if (data?.user.id !== snapshot.session?.user.id || !data) generation++;
  publish({ status: data ? 'authenticated' : 'anonymous', session: data });
});

type RequestOptions = { method?: string; body?: unknown; signal?: AbortSignal; auth?: boolean };

async function send(path: string, options: RequestOptions, token?: string) {
  const headers = new Headers({ Accept: 'application/json' });
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const multipart = options.body instanceof FormData;
  if (options.body !== undefined && !multipart) headers.set('Content-Type', 'application/json');
  try {
    return await fetch(`/api/v1${path}`, {
      method: options.method ?? 'GET', headers, credentials: 'include', signal: options.signal,
      body: options.body === undefined ? undefined : multipart ? options.body as FormData : JSON.stringify(options.body),
    });
  } catch (error) {
    if (error instanceof TypeError) throw new ApiError(503, 'Unable to reach TaskForge. Check your connection and try again.');
    throw error;
  }
}

async function responseError(response: Response) {
  const body = await response.json().catch(() => null) as { error?: { message?: string; code?: string } } | null;
  return new ApiError(response.status, body?.error?.message ?? `Request failed (${response.status}). Try again.`, body?.error?.code);
}

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) throw await responseError(response);
  if (response.status === 204) return undefined as T;
  return response.json().catch(() => { throw new ApiError(502, 'Unexpected server response. Try again.'); }) as Promise<T>;
}

async function sessionLock<T>(operation: () => Promise<T>): Promise<T> {
  return navigator.locks ? await navigator.locks.request('taskforge-session', operation) : operation();
}

function refresh() {
  if (refreshing) return refreshing;
  const started = generation;
  const oldToken = snapshot.session?.accessToken;
  const run = async () => {
    if (generation !== started || snapshot.session?.accessToken !== oldToken) return snapshot.session;
    try {
      const response = await send('/auth/refresh', { method: 'POST', auth: false });
      if (response.status === 401) {
        if (generation === started) publishSession(null);
        return null;
      }
      const result = await json<{ data: Session }>(response);
      if (generation === started) publishSession(result.data);
      return generation === started ? result.data : null;
    } catch (error) {
      if (generation === started && !snapshot.session) publish({ status: 'error', session: null, error: errorMessage(error) });
      throw error;
    }
  };
  refreshing = sessionLock(run).finally(() => { refreshing = null; });
  return refreshing;
}

export const auth = {
  subscribe(listener: () => void) { subscribers.add(listener); return () => { subscribers.delete(listener); }; },
  snapshot: () => snapshot,
  initialize() { if (snapshot.status === 'loading') void refresh().catch(() => {}); },
  retry() { publish({ status: 'loading', session: null }); void refresh().catch(() => {}); },
  async signIn(mode: 'login' | 'register', fields: { email: string; password: string; name?: string }) {
    if (refreshing) await refreshing.catch(() => null);
    return sessionLock(async () => {
      const result = await json<{ data: Session }>(await send(`/auth/${mode}`, { method: 'POST', body: fields, auth: false }));
      generation++;
      publishSession(result.data);
      return result.data.user;
    });
  },
  async signOut() {
    if (refreshing) await refreshing.catch(() => null);
    await sessionLock(async () => {
      await json<void>(await send('/auth/logout', { method: 'POST', auth: false }));
      generation++;
      publishSession(null);
    });
  },
  updateUser(user: User) {
    if (snapshot.session?.user.id === user.id) publishSession({ ...snapshot.session, user });
  },
  clearSession() {
    generation++;
    publishSession(null);
  },
};

async function request(path: string, options: RequestOptions = {}) {
  const started = generation;
  const token = options.auth === false ? undefined : snapshot.session?.accessToken;
  const response = await send(path, options, token);
  if (response.status !== 401 || options.auth === false || !token || generation !== started) return response;
  const newer = snapshot.session?.accessToken;
  const session = newer && newer !== token ? snapshot.session : await refresh();
  if (!session || generation !== started) return response;
  return send(path, options, session.accessToken);
}

export async function api<T>(path: string, options?: RequestOptions): Promise<T> {
  return json<T>(await request(path, options));
}

export async function getData<T>(path: string, options?: RequestOptions): Promise<T> {
  return (await api<{ data: T }>(path, options)).data;
}

export async function getFile(path: string, signal?: AbortSignal) {
  const response = await request(path, { signal });
  if (!response.ok) throw await responseError(response);
  return response.blob();
}

export async function download(path: string, filename: string) {
  const objectUrl = URL.createObjectURL(await getFile(path));
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export function queryString(values: object) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== '') params.set(name, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export async function getAll<T>(path: string, filters: object = {}, signal?: AbortSignal) {
  const first = await api<Page<T>>(`${path}${queryString({ ...filters, page: 1, limit: 100 })}`, { signal });
  const result = [...first.data];
  const batchSize = 3;
  for (let page = 2; page <= first.pagination.totalPages; page += batchSize) {
    const count = Math.min(batchSize, first.pagination.totalPages - page + 1);
    const pages = await Promise.all(Array.from({ length: count }, (_, offset) =>
      api<Page<T>>(`${path}${queryString({ ...filters, page: page + offset, limit: 100 })}`, { signal })));
    for (const next of pages) result.push(...next.data);
  }
  return result;
}
