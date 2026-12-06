'use client';

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  meta: PageMeta;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: PageMeta;
  requestId?: string;
  error?: { code: string; message: string; details?: unknown; requestId?: string };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  /** First message for a given field path, from the validation envelope. */
  fieldError(field: string): string | undefined {
    if (!Array.isArray(this.details)) return undefined;
    const entry = (this.details as Array<{ field?: string; messages?: string[] }>).find(
      (item) => item.field === field || item.field?.endsWith(`.${field}`),
    );
    return entry?.messages?.[0];
  }
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/([.*+?^${}()|[\]\\])/g, '\\$1')}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function activeStoreId(): string | null {
  return typeof window === 'undefined' ? null : window.localStorage.getItem('tasnim.activeStoreId');
}

export function setActiveStoreId(storeId: string | null) {
  if (typeof window === 'undefined') return;
  if (storeId) window.localStorage.setItem('tasnim.activeStoreId', storeId);
  else window.localStorage.removeItem('tasnim.activeStoreId');
}

type Query = Record<string, string | number | boolean | null | undefined>;
type Body = Record<string, unknown> | unknown[] | undefined;

interface RequestOptions {
  query?: Query;
  body?: Body;
  signal?: AbortSignal;
  redirectOn401?: boolean;
}

function buildPath(path: string, query?: Query) {
  const base = path.startsWith('/') ? path : `/${path}`;
  if (!query) return `/api/v1${base}`;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const search = params.toString();
  return `/api/v1${base}${search ? `?${search}` : ''}`;
}

export async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') {
    const csrf = readCookie('tasnim_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  const storeId = activeStoreId();
  if (storeId) headers['X-Store-Id'] = storeId;

  const response = await fetch(buildPath(path, options.query), {
    method,
    headers,
    credentials: 'include',
    cache: 'no-store',
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });

  let payload: Envelope<T> | null = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text) as Envelope<T>;
    } catch {
      payload = null;
    }
  }

  if (!response.ok || (payload && payload.success === false)) {
    const error = payload?.error;
    const apiError = new ApiError(
      response.status,
      error?.code ?? `HTTP_${response.status}`,
      error?.message ?? response.statusText ?? 'Request failed',
      error?.details,
      error?.requestId,
    );
    if (response.status === 401 && options.redirectOn401 !== false && typeof window !== 'undefined') {
      const next = encodeURIComponent(window.location.pathname + window.location.search);
      if (!window.location.pathname.startsWith('/login')) window.location.assign(`/login?next=${next}`);
    }
    throw apiError;
  }

  return (payload?.data ?? (null as T)) as T;
}

export async function requestPage<T>(path: string, query?: Query): Promise<Paginated<T>> {
  const base = path.startsWith('/') ? path : `/${path}`;
  const url = buildPath(base, query);
  const headers: Record<string, string> = { Accept: 'application/json' };
  const storeId = activeStoreId();
  if (storeId) headers['X-Store-Id'] = storeId;
  const response = await fetch(url, { headers, credentials: 'include', cache: 'no-store' });
  const text = await response.text();
  const payload = text ? (JSON.parse(text) as Envelope<T[]>) : null;
  if (!response.ok || payload?.success === false) {
    throw new ApiError(
      response.status,
      payload?.error?.code ?? `HTTP_${response.status}`,
      payload?.error?.message ?? 'Request failed',
      payload?.error?.details,
      payload?.error?.requestId,
    );
  }
  return { items: payload?.data ?? [], meta: payload?.meta ?? { page: 1, pageSize: 20, total: 0, totalPages: 1 } };
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: Body) => request<T>('POST', path, { body }),
  patch: <T>(path: string, body?: Body) => request<T>('PATCH', path, { body }),
  put: <T>(path: string, body?: Body) => request<T>('PUT', path, { body }),
  del: <T>(path: string) => request<T>('DELETE', path),
  page: requestPage,
};

export async function uploadFile(file: File, entityType = 'PRODUCT', entityId?: string) {
  const form = new FormData();
  form.append('file', file);
  form.append('entityType', entityType);
  if (entityId) form.append('entityId', entityId);
  const headers: Record<string, string> = {};
  const csrf = readCookie('tasnim_csrf');
  if (csrf) headers['X-CSRF-Token'] = csrf;
  const storeId = activeStoreId();
  if (storeId) headers['X-Store-Id'] = storeId;
  const response = await fetch('/api/v1/uploads', { method: 'POST', body: form, headers, credentials: 'include' });
  const payload = (await response.json()) as Envelope<{ id: string; url: string }>;
  if (!response.ok || payload.success === false) {
    throw new ApiError(response.status, payload.error?.code ?? 'UPLOAD_FAILED', payload.error?.message ?? 'Upload failed');
  }
  return payload.data;
}

/** Extracts a human-readable message from any thrown value. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong';
}
